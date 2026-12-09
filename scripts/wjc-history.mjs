// Historical World Juniors results from Wikipedia → config/wjc/history.json [{year,date,a,b,ga,gb,ot,round,host}]
import fs from "node:fs";
import { parseWiki } from "../public/assets/wjcsim.js";
const CODES = new Set(["CAN","USA","SWE","FIN","CZE","SVK","SUI","GER","LAT","NOR","DEN","KAZ","AUT","RUS"]);
const HOST = { 2018: "USA", 2019: "CAN", 2020: "CZE", 2021: "CAN", 2022: "CAN", 2023: "CAN", 2024: "SWE", 2025: "CAN", 2026: "USA" };
const names = { 2018: "2018_World_Junior_Ice_Hockey_Championships", 2019: "2019_World_Junior_Ice_Hockey_Championships", 2020: "2020_World_Junior_Ice_Hockey_Championships", 2021: "2021_World_Junior_Ice_Hockey_Championships", 2022: "2022_World_Junior_Ice_Hockey_Championships", 2023: "2023_World_Junior_Ice_Hockey_Championships", 2024: "2024_World_Junior_Ice_Hockey_Championships", 2025: "2025_World_Junior_Ice_Hockey_Championships", 2026: "2026_World_Junior_Ice_Hockey_Championships" };
const out = [];
for (const [year, page] of Object.entries(names)) {
  const j = await (await fetch(`https://en.wikipedia.org/w/api.php?action=parse&page=${page}&prop=wikitext&format=json&formatversion=2`)).json();
  const wt = j.parse?.wikitext ?? "";
  const top = wt.split(/\n==\s*Division I\s*==/i)[0]; // top division only
  const games = parseWiki(top, CODES);
  console.log(year, games.length);
  for (const g of games) out.push({ year: +year, host: HOST[year], ...g });
}
fs.writeFileSync("config/wjc/history.json", JSON.stringify(out));
console.log("total", out.length);
