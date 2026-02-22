import app from "../app"


const homeRouter = app.get("/", (req, res)=>{
    res.json({
        message: "Wellcome to the home page of the Aurex backend."
    });
});

export default homeRouter;