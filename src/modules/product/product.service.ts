import { IProduct } from "../../common/interfaces";
import { NotFoundException } from "../../common/exceptions";
import { ProductRepository } from "../../DB/repository/product.repository";
import { CreateProductDTO, ListProductsQueryDTO, UpdateProductDTO } from "./product.dto";
import { IPagination } from "./product.entity";
import { QueryFilter } from "mongoose";
import { broadcast } from "../../common/services";
import { escapeRegex } from "../../common/utils";

class ProductService {
    private readonly productRepository: ProductRepository;
    constructor() {
        this.productRepository = new ProductRepository();
    }

    async create(data: CreateProductDTO): Promise<IProduct> {
        const product = await this.productRepository.createOne({ data });
        broadcast("product");
        return product;
    }

    async list(query: ListProductsQueryDTO): Promise<{ data: IProduct[], pagination: IPagination; }> {
        const { search, minPrice, maxPrice, page = 1, limit = 20 } = query;

        const filter: QueryFilter<IProduct> = { isActive: true };
        if (search) {
            filter.name = { $regex: escapeRegex(search), $options: "i" };
        }
        if (minPrice !== undefined || maxPrice !== undefined) {
            filter.price = {};
            if (minPrice !== undefined) { filter.price.$gte = minPrice; }
            if (maxPrice !== undefined) { filter.price.$lte = maxPrice; }
        }

        // Lowest stock first, so low-stock products are easy to spot.
        const [data, total] = await Promise.all([
            this.productRepository.find({ filter, options: { page, limit, sort: { quantity: 1 }, lean: true } }),
            this.productRepository.count({ filter }),
        ]);

        return {
            data,
            pagination: { page, limit, total, pages: Math.ceil(total / limit) },
        };
    }

    async getById(id: string): Promise<IProduct> {
        const product = await this.productRepository.findById({ id, options: { lean: true } });
        if (!product) {
            throw new NotFoundException("Product not found");
        }
        return product;
    }

    async getByCode(code: string): Promise<IProduct> {
        const product = await this.productRepository.findOne({
            filter: { productCode: code, isActive: true },
            options: { lean: true },
        });
        if (!product) {
            throw new NotFoundException("Product not found");
        }
        return product;
    }

    async update(id: string, data: UpdateProductDTO): Promise<IProduct> {
        const product = await this.productRepository.findByIdAndUpdate({ id, data });
        if (!product) {
            throw new NotFoundException("Product not found");
        }
        broadcast("product");
        return product;
    }

    async delete(id: string): Promise<IProduct> {
        const product = await this.productRepository.findByIdAndUpdate({
            id,
            data: { isActive: false }
        });
        if (!product) {
            throw new NotFoundException("Product not found");
        }
        broadcast("product");
        return product;
    }
}

export default new ProductService();
