const { SESClient, SendEmailCommand } = require("@aws-sdk/client-ses");
const { fromEnv } = require("@aws-sdk/credential-provider-env");

const sesClient = new SESClient({
  region: process.env.REGION,
  credentials: fromEnv(),
});

const sendSESMail = async ({ recipient, subject, body, source }) => {
  const params = {
    Destination: {
      ToAddresses: [recipient],
    },
    Message: {
      Body: {
        Text: {
          Data: body,
        },
      },
      Subject: {
        Data: subject,
      },
    },
    Source: source,
  };

  const command = new SendEmailCommand(params);
  return await sesClient.send(command);
};

module.exports = {
  sendSESMail,
};
