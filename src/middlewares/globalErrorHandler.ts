import { Request, Response, NextFunction } from "express";
import { HttpError } from "http-errors";
import { config } from "../shared/config/config";


const globalErrorHandler= (
    err:HttpError,
    req:Request,
    res:Response,
    next:NextFunction
)=>{
    console.error(`❌ Error: ${req.method} ${req.path}`);
    console.error(`   Message: ${err.message}`);
    if (config.nodeEnv !== 'production') {
      console.error(`   Stack: ${err.stack}`);
    }

    const statusCode = err.statusCode || 500;

    // Forward a machine-readable error code when one was attached by
    // createHttpError(..., { code }) — preexisting fields/behavior unchanged.
    type CodeError = HttpError & { code?: string };
    const code = (err as CodeError).code;

    return res.status(statusCode).json({
        message:err.message,
        code,
        errorStack:config.nodeEnv === "development" ? err.stack:"",
        success:false,
    });
};

export default globalErrorHandler;