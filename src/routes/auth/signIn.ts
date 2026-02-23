import { Router } from "express";

const signInRouter = Router();

signInRouter.get("/login", (req, res) => {
  res.json({ message: "Wellcome to the SignIn page of the Aurex backend." });
});

export default signInRouter;