import { Router } from "express";

const createUserRouter = Router();

createUserRouter.get("/createUser", (req, res) => {
  res.json({ message: "Wellcome to the createUser page of the Aurex backend." });
});

export default createUserRouter;