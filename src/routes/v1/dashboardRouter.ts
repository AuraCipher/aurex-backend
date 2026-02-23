import { Router } from "express";
import { dashboard } from "../../controllers/dashboardController";

const dashboardRouter = Router();

dashboardRouter.get("/dashboard", dashboard);

export default dashboardRouter;