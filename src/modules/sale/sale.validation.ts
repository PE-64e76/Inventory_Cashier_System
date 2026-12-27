import { z } from "zod";
import { generalValidationFields } from "../../common/validation";
import { PaymentMethodEnum, SaleStatusEnum } from "../../common/enum";

export const createSale = {
    body: z.strictObject({
        items: z.array(z.strictObject({
            productId: generalValidationFields.id,
            quantity: z.number({ error: "Quantity is required" }).int().min(1),
        })).min(1, { error: "Sale must have at least one item" }),
        discount: z.number().min(0).default(0),
        paymentMethod: z.enum(PaymentMethodEnum).default(PaymentMethodEnum.Cash),
        notes: z.string().max(500).optional(),
        requestId: z.string().min(16).max(64).optional(),
    })
};

export const saleId = {
    params: z.strictObject({
        id: generalValidationFields.id
    })
};

export const listSales = {
    query: z.strictObject({
        status: z.enum(SaleStatusEnum).optional(),
        startDate: z.iso.date().optional(),
        endDate: z.iso.date().optional(),
        invoiceNumber: z.string().optional(),
        page: z.coerce.number().min(1).optional(),
        limit: z.coerce.number().min(1).max(100).optional(),
    })
};

export const dailyReport = {
    query: z.strictObject({
        date: z.iso.date().optional(),
    })
};
