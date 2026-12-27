import type { Request, Response } from "express";
import { Router } from "express";
import productService from "./product.service";
import { successResponse } from "../../common/response";
import * as validators from "./product.validation";
import { authentication, authorization, validation } from "../../middleware";
import { RoleEnum } from "../../common/enum";

const router = Router();

router.use(authentication());

router.post("/",
    authorization(RoleEnum.Admin),
    validation(validators.createProduct),
    async (req: Request, res: Response) => {
        const data = await productService.create(req.body);
        return successResponse({ res, status: 201, data });
    });

router.get("/",
    validation(validators.listProducts),
    async (req: Request, res: Response) => {
        const { data, pagination } = await productService.list(req.query as any);
        return successResponse({ res, data: { products: data, pagination } });
    });

router.get("/code/:code",
    validation(validators.productByCode),
    async (req: Request, res: Response) => {
        const data = await productService.getByCode(req.params.code as string);
        return successResponse({ res, data });
    });

router.get("/:id",
    validation(validators.productId),
    async (req: Request, res: Response) => {
        const data = await productService.getById(req.params.id as string);
        return successResponse({ res, data });
    });

router.put("/:id",
    authorization(RoleEnum.Admin),
    validation(validators.updateProduct),
    async (req: Request, res: Response) => {
        const data = await productService.update(req.params.id as string, req.body);
        return successResponse({ res, data });
    });

router.delete("/:id",
    authorization(RoleEnum.Admin),
    validation(validators.productId),
    async (req: Request, res: Response) => {
        const data = await productService.delete(req.params.id as string);
        return successResponse({ res, data });
    });

export default router;
