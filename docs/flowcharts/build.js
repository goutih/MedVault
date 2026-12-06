const fs = require("fs"),
  { render } = require("./engine"),
  defs = require("./diagrams");
for (const [name, def] of Object.entries(defs))
  fs.writeFileSync(name + ".svg", render(def));
console.log(Object.keys(defs).join("\n"));
