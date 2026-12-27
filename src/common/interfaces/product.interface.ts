export interface IProduct {
    name: string;
    price: number;
    quantity: number;
    productCode: string;
    isActive: boolean;

    createdAt: Date;
    updatedAt: Date;
}
