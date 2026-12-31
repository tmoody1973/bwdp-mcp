import "../shared/tokens.css";
import "./style.css";
import { createView } from "../shared/app.js";
import { render, skeleton } from "./view.js";

createView("county ranking", { tool: "compare_counties", skeleton, render });
