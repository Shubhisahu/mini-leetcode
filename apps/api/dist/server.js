"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
const problems_1 = __importDefault(require("./routes/problems"));
const submissions_1 = __importDefault(require("./routes/submissions"));
const auth_1 = __importDefault(require("./routes/auth"));
const app = (0, express_1.default)();
const PORT = process.env.PORT || 8080;
app.use((0, cors_1.default)());
app.use(express_1.default.json());
app.get('/health', (req, res) => {
    res.status(200).json({ status: 'healthy', service: 'leetcode-clone-api' });
});
// Register routes
app.use('/api/problems', problems_1.default);
app.use('/api/submissions', submissions_1.default);
app.use('/api/auth', auth_1.default);
app.listen(PORT, () => {
    console.log(`[API] Server is running on port ${PORT}`);
});
