const swaggerOptions = {
  swaggerDefinition: {
    info: {
      title: "HRMS API ",
      version: "1.0.0",
      description: "HRMS API For Managing Human Resource Management System",
    },
  },
  apis: ["./src/routes/Jobs/jobs.js"], // Path to the API routes
};
module.exports = { swaggerOptions };
