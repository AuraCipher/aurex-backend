import { Router } from "express";

const homeRouter = Router();

homeRouter.get("/", (req, res) => {
  res.json({ message: "Wellcome to the home page of the Aurex backend." });
});

export default homeRouter;