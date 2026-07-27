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

    return res.status(statusCode).json({
        message:err.message,
        errorStack:config.nodeEnv === "development" ? err.stack:"",
    });
};

export default globalErrorHandler;