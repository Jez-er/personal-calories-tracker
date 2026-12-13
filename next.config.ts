import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // ExcelJS і better-sqlite3 працюють лише на сервері в Node.js
  serverExternalPackages: ["better-sqlite3", "exceljs"],
};

export default nextConfig;
