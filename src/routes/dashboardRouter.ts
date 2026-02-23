import { Router } from "express";

const dashboardRouter = Router();

dashboardRouter.get("/dashboard", (req, res) => {
  res.json({ message: "Wellcome to the Dashboard page of the Aurex backend." });
});

export default dashboardRouter;