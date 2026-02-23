import { Router } from "express";

const healthRouter = Router();

healthRouter.get("/health", (req, res)=>{
    res.json({
        status: "ok",
        message: "Aurex Backend health",
        health: "Excellent"
    });
});

export default healthRouter;