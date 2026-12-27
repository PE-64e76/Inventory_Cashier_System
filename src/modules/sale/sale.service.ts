import { QueryFilter, Types } from "mongoose";
import { BadRequestException, ConflictException, NotFoundException } from "../../common/exceptions";
import { ISale, ISaleItem } from "../../common/interfaces";
import { SaleStatusEnum } from "../../common/enum";
import { ProductRepository } from "../../DB/repository/product.repository";
import { SaleRepository } from "../../DB/repository/sale.repository";
import { CreateSaleDTO, DailyReportQueryDTO, ListSalesQueryDTO } from "./sale.dto";
import { IPagination } from "../product/product.entity";
import { IDailyReport, ITopProduct } from "./sale.entity";
import { broadcast } from "../../common/services";
import { escapeRegex, formatLocalDate, roundMoney, toLocalDayRange } from "../../common/utils";
import { runInTransaction } from "../../DB/transaction";

// A sale item always keeps its own productId (a stable reference), but its
// productName is only a snapshot taken at sale time. If the product is later
// renamed, every read of a sale should show the *current* name — the same
// way the Products/Cashier/search screens already do — rather than freezing
// whatever name happened to be true when the sale was made. Since items.productId
// is `ref: "Product"`, Mongoose can populate it directly; we then swap the
// live name in and put productId back to a plain id so the API shape is
// unchanged. If a product can no longer be resolved (e.g. data was removed
// outside the app), the original stored snapshot is kept as a safe fallback.
const PRODUCT_NAME_POPULATE = { path: "items.productId", select: "name" };

function resolveCurrentProductNames<T extends { items: ISaleItem[] }>(sale: T): T;
function resolveCurrentProductNames<T extends { items: ISaleItem[] }>(sale: T | null | undefined): T | null | undefined;
function resolveCurrentProductNames<T extends { items: ISaleItem[] }>(sale: T | null | undefined): T | null | undefined {
    if (!sale) return sale;
    sale.items = sale.items.map((item) => {
        const ref = item.productId as unknown;
        if (ref && typeof ref === "object" && "name" in ref) {
            const populated = ref as { _id: Types.ObjectId; name: string };
            return { ...item, productName: populated.name ?? item.productName, productId: populated._id };
        }
        return item;
    });
    return sale;
}

class SaleService {
    private readonly saleRepository: SaleRepository;
    private readonly productRepository: ProductRepository;
    constructor() {
        this.saleRepository = new SaleRepository();
        this.productRepository = new ProductRepository();
    }

    private async returnStock(items: ISaleItem[]): Promise<void> {
        for (const item of items) {
            await this.productRepository.updateOne({
                filter: { _id: item.productId },
                data: { $inc: { quantity: item.quantity } },
            });
        }
    }

    async create(data: CreateSaleDTO, cashierId: Types.ObjectId): Promise<ISale> {
        const sale = await runInTransaction(() => this.takeStockAndSave(data, cashierId));

        // Notify every other open instance: this sale changed both the sales
        // records and product stock levels.
        broadcast("sale");
        broadcast("product");

        return sale;
    }

    // Must run in a transaction: any error undoes the stock already taken.
    private async takeStockAndSave({ items, discount, paymentMethod, notes, requestId }: CreateSaleDTO, cashierId: Types.ObjectId): Promise<ISale> {
        if (requestId) {
            const saved = await this.saleRepository.findOne({ filter: { requestId, cashierId } });
            if (saved) {
                return saved;
            }
        }

        const saleItems: ISaleItem[] = [];
        let subtotal = 0;

        for (const item of items) {
            const product = await this.productRepository.findById({ id: item.productId });
            if (!product) {
                throw new NotFoundException(`Product not found: ${item.productId}`);
            }
            if (!product.isActive) {
                throw new BadRequestException(`Product is not active: ${product.name}`);
            }

            const total = roundMoney(product.price * item.quantity);
            subtotal = roundMoney(subtotal + total);

            saleItems.push({
                productId: product._id as Types.ObjectId,
                productName: product.name,
                productCode: product.productCode,
                quantity: item.quantity,
                price: product.price,
                total,
            });
        }

        const total = roundMoney(subtotal - discount);
        if (total < 0) {
            throw new BadRequestException("Discount cannot be greater than subtotal");
        }

        for (const item of saleItems) {
            // Only matches while enough is left, so stock can never go below zero.
            const result = await this.productRepository.updateOne({
                filter: { _id: item.productId, quantity: { $gte: item.quantity } },
                data: { $inc: { quantity: -item.quantity } },
            });
            if (result.matchedCount === 0) {
                throw new BadRequestException(`Insufficient quantity for: ${item.productName}`);
            }
        }

        return this.saleRepository.createOne({
            data: {
                items: saleItems,
                subtotal,
                discount,
                total,
                cashierId,
                paymentMethod,
                notes,
                requestId,
                status: SaleStatusEnum.Completed,
            },
        });
    }

    async list(query: ListSalesQueryDTO): Promise<{ data: ISale[], pagination: IPagination; }> {
        const { status, startDate, endDate, invoiceNumber, page = 1, limit = 20 } = query;

        const filter: QueryFilter<ISale> = {};
        if (status) {
            filter.status = status;
        }
        if (invoiceNumber) {
            filter.invoiceNumber = { $regex: escapeRegex(invoiceNumber.trim()), $options: "i" };
        }
        if (startDate || endDate) {
            filter.createdAt = {};
            if (startDate) { filter.createdAt.$gte = toLocalDayRange(startDate).start; }
            if (endDate) { filter.createdAt.$lt = toLocalDayRange(endDate).end; }
        }

        const [data, total] = await Promise.all([
            this.saleRepository.find({
                filter,
                options: {
                    page, limit, sort: { createdAt: -1 }, lean: true,
                    populate: [
                        { path: "cashierId", select: "firstName lastName" },
                        { path: "cancelledBy", select: "firstName lastName" },
                        PRODUCT_NAME_POPULATE,
                    ],
                },
            }),
            this.saleRepository.count({ filter }),
        ]);

        return {
            data: data.map((sale) => resolveCurrentProductNames(sale)),
            pagination: { page, limit, total, pages: Math.ceil(total / limit) },
        };
    }

    async getById(id: string): Promise<ISale> {
        const sale = await this.saleRepository.findById({
            id,
            options: {
                lean: true,
                populate: [
                    { path: "cashierId", select: "firstName lastName" },
                    { path: "cancelledBy", select: "firstName lastName" },
                    PRODUCT_NAME_POPULATE,
                ],
            },
        });
        if (!sale) {
            throw new NotFoundException("Sale not found");
        }
        return resolveCurrentProductNames(sale);
    }

    async cancel(id: string, cancelledBy: Types.ObjectId) {
        const sale = await this.saleRepository.findById({ id });
        if (!sale) {
            throw new NotFoundException("Sale not found");
        }
        await runInTransaction(async () => {
            // Only one of two simultaneous cancels can match, so stock is returned once.
            const claimed = await this.saleRepository.updateOne({
                filter: { _id: sale._id, status: { $ne: SaleStatusEnum.Cancelled } },
                data: { status: SaleStatusEnum.Cancelled, cancelledBy, cancelledAt: new Date() },
            });
            if (claimed.matchedCount === 0) {
                throw new ConflictException("Sale is already cancelled");
            }
            await this.returnStock(sale.items);
        });

        broadcast("sale");
        broadcast("product");

        return resolveCurrentProductNames(await this.saleRepository.findById({
            id,
            options: {
                lean: true,
                populate: [
                    { path: "cashierId", select: "firstName lastName" },
                    { path: "cancelledBy", select: "firstName lastName" },
                    PRODUCT_NAME_POPULATE,
                ],
            },
        }));
    }

    async dailyReport({ date }: DailyReportQueryDTO): Promise<IDailyReport> {
        const reportDate = date ? new Date(date) : new Date();
        const { start, end } = toLocalDayRange(date || formatLocalDate(reportDate));

        const sales = (await this.saleRepository.find({
            filter: { createdAt: { $gte: start, $lt: end } },
            options: { lean: true, populate: [PRODUCT_NAME_POPULATE] },
        })).map((sale) => resolveCurrentProductNames(sale));

        const completedSales = sales.filter((sale) => sale.status === SaleStatusEnum.Completed);
        const cancelledSales = sales.filter((sale) => sale.status === SaleStatusEnum.Cancelled);

        const totalRevenue = roundMoney(completedSales.reduce((sum, sale) => sum + sale.total, 0));
        const totalDiscount = roundMoney(completedSales.reduce((sum, sale) => sum + sale.discount, 0));
        const totalItems = completedSales.reduce(
            (sum, sale) => sum + sale.items.reduce((itemSum: number, item: ISaleItem) => itemSum + item.quantity, 0),
            0,
        );

        // Aggregate quantity/revenue per product across today's completed sales,
        // sorted so the highest-revenue product appears first.
        const productTotals = new Map<string, ITopProduct>();
        for (const sale of completedSales) {
            for (const item of sale.items as ISaleItem[]) {
                const key = String(item.productId);
                const existing = productTotals.get(key);
                if (existing) {
                    existing.quantity += item.quantity;
                    existing.revenue = roundMoney(existing.revenue + item.total);
                } else {
                    productTotals.set(key, {
                        productId: key,
                        productName: item.productName,
                        quantity: item.quantity,
                        revenue: item.total,
                    });
                }
            }
        }
        const topProducts = Array.from(productTotals.values()).sort((a, b) => b.revenue - a.revenue);

        return {
            date: reportDate,
            totalSales: sales.length,
            completedSales: completedSales.length,
            cancelledSales: cancelledSales.length,
            totalRevenue,
            totalDiscount,
            totalItems,
            averageSale: completedSales.length > 0 ? roundMoney(totalRevenue / completedSales.length) : 0,
            topProducts,
        };
    }
}

export default new SaleService();
