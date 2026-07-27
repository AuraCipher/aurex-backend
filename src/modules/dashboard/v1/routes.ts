import { Router } from "express";
import { dashboard } from "./dashboardController";

const dashboardRouter = Router();

dashboardRouter.get("/dashboard", dashboard);

export default dashboardRouter;