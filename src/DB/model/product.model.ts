import { model, Model, models, Schema } from "mongoose";
import { IProduct } from "../../common/interfaces";

const productSchema = new Schema<IProduct>({
    name: {
        type: String,
        required: [true, "Product name is required"],
        trim: true,
        minLength: [2, "Product name must be at least 2 characters"],
    },
    price: {
        type: Number,
        required: [true, "Price is required"],
        min: [0, "Price must be positive"],
    },
    quantity: {
        type: Number,
        required: [true, "Quantity is required"],
        min: [0, "Quantity must be zero or more"],
        default: 0,
    },
    productCode: {
        type: String,
        unique: true,
    },
    isActive: {
        type: Boolean,
        default: true,
    },
}, {
    timestamps: true,
    strict: true,
    strictQuery: true,
    collection: "Products",
});

// Generate a unique numeric product code before saving
productSchema.pre("save", async function (this) {
    if (!this.isNew || this.productCode) {
        return;
    }

    const timestamp = Date.now().toString();
    const random = Math.floor(Math.random() * 10000).toString().padStart(4, "0");
    let productCode = `${timestamp}${random}`;

    const existing = await ProductModel.findOne({ productCode });
    if (existing) {
        const extraRandom = Math.floor(Math.random() * 1000).toString().padStart(3, "0");
        productCode = `${productCode}${extraRandom}`;
    }
    this.productCode = productCode;
});

productSchema.index({ name: "text" });

export const ProductModel: Model<IProduct> = models.Product || model<IProduct>("Product", productSchema);
