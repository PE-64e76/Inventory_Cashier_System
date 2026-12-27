import { Types } from "mongoose";
import { PaymentMethodEnum, SaleStatusEnum } from "../enum";

export interface ISaleItem {
    productId: Types.ObjectId;
    productName: string;
    productCode?: string;
    quantity: number;
    price: number;
    total: number;
}

export interface ISale {
    invoiceNumber: string;
    // Chosen by the client per checkout, so resending it after a lost connection cannot sell twice.
    requestId?: string;
    items: ISaleItem[];
    subtotal: number;
    discount: number;
    total: number;
    cashierId: Types.ObjectId;
    status: SaleStatusEnum;
    paymentMethod: PaymentMethodEnum;
    notes?: string;
    cancelledBy?: Types.ObjectId;
    cancelledAt?: Date;

    createdAt: Date;
    updatedAt: Date;
}
