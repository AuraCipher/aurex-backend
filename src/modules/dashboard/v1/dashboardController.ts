import { Request, Response, NextFunction } from "express";

const dashboard = async (
    req:Request,
    res:Response,
    next:NextFunction
)=>{
    res.json({message:"Dashboard"});
};  

export { dashboard };