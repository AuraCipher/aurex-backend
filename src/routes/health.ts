import app from "../app"s

app.get("/health", (req, res)=>{
    res.json({
        status: "ok",
        message: "Aurex Backend is running perfectly"
    });
});

