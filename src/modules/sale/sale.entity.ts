export interface ITopProduct {
    productId: string;
    productName: string;
    quantity: number;
    revenue: number;
}

export interface IDailyReport {
    date: Date;
    totalSales: number;
    completedSales: number;
    cancelledSales: number;
    totalRevenue: number;
    totalDiscount: number;
    totalItems: number;
    averageSale: number;
    topProducts: ITopProduct[];
}
