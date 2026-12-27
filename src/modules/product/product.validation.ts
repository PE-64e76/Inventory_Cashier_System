import { z } from "zod";
import { generalValidationFields } from "../../common/validation";

const productBody = {
    name: z.string({ error: "Product name is required" }).min(2).max(100),
    price: z.number({ error: "Price is required" }).min(0),
    quantity: z.number({ error: "Quantity is required" }).min(0).default(0),
};

export const createProduct = {
    body: z.strictObject(productBody)
};

export const updateProduct = {
    params: z.strictObject({
        id: generalValidationFields.id
    }),
    body: z.strictObject({
        name: productBody.name.optional(),
        price: productBody.price.optional(),
        quantity: productBody.quantity.optional(),
        isActive: z.boolean().optional(),
    })
};

export const productId = {
    params: z.strictObject({
        id: generalValidationFields.id
    })
};

export const productByCode = {
    params: z.strictObject({
        code: z.string({ error: "Product code is required" })
    })
};

export const listProducts = {
    query: z.strictObject({
        search: z.string().optional(),
        minPrice: z.coerce.number().min(0).optional(),
        maxPrice: z.coerce.number().min(0).optional(),
        page: z.coerce.number().min(1).optional(),
        limit: z.coerce.number().min(1).max(100).optional(),
    })
};
