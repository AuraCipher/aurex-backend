import express from "express";
import dotenv from "dotenv";
import cors from "cors";


const app = express();
dotenv.config();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 9000;

app.get("/health", (req, res)=>{
    res.json({
        status: "ok",
        message: "Aurex Backend is running perfectly"
    });
});

app.listen(PORT, ()=>{
    console.log(`Server running on http://localhost:${PORT}`);
});

