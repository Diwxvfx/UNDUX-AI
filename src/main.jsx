import { createRoot } from "react-dom/client";

import App from "./App.jsx";
import "./styles/app.css";

// No StrictMode wrapper: its dev-only double effects would launch two sample runs on the landing panel.
createRoot(document.getElementById("root")).render(<App />);
