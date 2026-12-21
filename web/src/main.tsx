import { createRoot } from "react-dom/client";
import "@xyflow/react/dist/style.css";
import "./styles.css";
import { App } from "./App";

const root = createRoot(document.getElementById("root")!);
if (location.pathname === "/team") {
  document.title = "Teams · AgentGraph";
  void import("./Teams").then(({ Teams }) => root.render(<Teams />));
} else root.render(<App />);
