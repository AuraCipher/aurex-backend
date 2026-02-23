import { Request, Response, NextFunction } from "express";

const signIn = async (
    req:Request,
    res:Response,
    next:NextFunction
)=>{
    res.json({message:"Login Sucessfull"});
};  

export { signIn };