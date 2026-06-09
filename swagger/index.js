const { joinObject } = require("../Utils");
const perks = require("./perks.json");
const employee = require("./employee.json");
const extra = require("./extra.json");
const leave = require("./leave.json");
const { url, port } = require("../config");

const host = `${url?.replace(/^https?:\/\//, "")}:${port}`;
const paths = [perks, extra, employee, leave];
const mappedPaths = joinObject(paths);

const swaggerJsdoc = {
  swagger: "2.0",
  info: {
    version: "1.0.0",
    title: "Virtuosway HRMS",
    description: "Yet Another HRMS API",
    license: {
      name: "MIT",
      url: "https://opensource.org/licenses/MIT",
    },
  },
  host,
  basePath: "/api",
  tags: [
    {
      name: "Perks",
      description: "API for perks",
    },
    {
      name: "Employee",
      description: "API for employee",
    },
    {
      name: "Leave",
      description: "API for leave",
    },
    {
      name: "Extra",
      description: "API for additional features",
    },
  ],
  schemes: ["https"],
  consumes: ["application/json"],
  produces: ["application/json"],
  paths: mappedPaths,
};

module.exports = swaggerJsdoc;
