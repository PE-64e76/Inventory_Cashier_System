import type { NextFunction, Request, Response } from "express";
import { TokenTypeEnum } from "../common/enum";
import { BadRequestException, UnauthorizedException } from "../common/exceptions";
import { TokenService } from "../common/services";


export const authentication = (tokenType = TokenTypeEnum.ACCESS) => {
    return async (req: Request, _res: Response, next: NextFunction) => {
        const tokenService: TokenService = new TokenService;
        let [schema, credentials] = req.headers.authorization?.split(" ") || [];
        if ((!schema || !credentials) && typeof req.query.token === "string") {
            // EventSource (used for real-time sync) can't set custom headers.
            schema = "Bearer";
            credentials = req.query.token;
        }
        if (!schema || !credentials) {
            throw new UnauthorizedException("Missing authentication key or invalid approach");
        }

        switch (schema) {
            case 'Bearer':
                const { user, decoded } = await tokenService.decodeToken({ token: credentials, tokenType });
                req.user = user;
                req.decoded = decoded;
                break;
            default:
                throw new BadRequestException("Missing authentication schema");
        }
        next();
    };
};
