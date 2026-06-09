const crypto = require("crypto");
const {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
} = require("@aws-sdk/client-s3");
const {
  getSignedUrl: getPreSignedUrl,
} = require("@aws-sdk/s3-request-presigner");
const {
  aws: { accessKeyId, secretAccessKey, s3 },
} = require("../config");

const getAwsS3Configuration = () => {
  return {
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
    region: s3.region,
  };
};

const getSignedUrl = async (fileName, bucketName = s3.bucket) => {
  const s3Configuration = getAwsS3Configuration();
  const client = new S3Client(s3Configuration);
  const command = new GetObjectCommand({
    Bucket: bucketName,
    Key: fileName,
  });
  const url = await getPreSignedUrl(client, command, { expiresIn: 15 * 60 });
  return url;
};

const getUploadUrl = async (
  ext,
  fileType = `image/${ext}`,
  bucketName = s3.bucket
) => {
  const s3Configuration = getAwsS3Configuration();
  const client = new S3Client(s3Configuration);
  const key = `${crypto.randomBytes(16).toString("hex")}.${ext}`;
  const uploadParams = {
    Bucket: bucketName,
    Key: key,
    ContentType: fileType,
    Metadata: {
      "Content-Disposition": "inline", // Set the Content-Disposition to 'inline'
    },
  };
  const command = new PutObjectCommand(uploadParams);
  const url = await getPreSignedUrl(client, command, {
    expiresIn: 15 * 60,
  });
  const readUrl = `https://${bucketName}.s3.${
    s3.region
  }.amazonaws.com/${encodeURIComponent(key)}`;
  return { url, readUrl };
};

const uploadFile = async (file, filename, bucketName = s3.bucket) => {
  const s3Configuration = getAwsS3Configuration();
  const s3Client = new S3Client(s3Configuration);
  const uploadParams = {
    Bucket: bucketName,
    Key: file.originalname,
    Body: file.buffer,
    ContentType: file.mimetype,
    Metadata: {
      "Content-Disposition": "inline", // Set the Content-Disposition to 'inline'
    },
  };
  await s3Client.send(new PutObjectCommand(uploadParams));
  const url = `https://${bucketName}.s3.${s3.region}.amazonaws.com/${file.originalname}`;
  return url;
};

const uploadMultipleFiles = async (files, bucketName = s3.bucket) => {
  const s3Configuration = getAwsS3Configuration();
  const s3Client = new S3Client(s3Configuration);

  const uploadPromises = files.slice(0, 5).map(async (file) => {
    const uploadParams = {
      Bucket: bucketName,
      Key: file.originalname,
      Body: file.buffer,
      ContentType: file.mimetype,
      Metadata: {
        "Content-Disposition": "inline",
      },
    };

    await s3Client.send(new PutObjectCommand(uploadParams));

    return `https://${bucketName}.s3.${s3.region}.amazonaws.com/${file.originalname}`;
  });

  return Promise.all(uploadPromises);
};

const deleteFile = async (fileName, bucketName = s3.bucket) => {
  try {
    const s3Configuration = getAwsS3Configuration();
    const s3Client = new S3Client(s3Configuration);

    console.log("🚀 Deleting file from S3:", fileName);

    const deleteParams = {
      Bucket: bucketName,
      Key: fileName,
    };

    const response = await s3Client.send(new DeleteObjectCommand(deleteParams));

    // Check if deletion was successful (S3 does not return an error if the file does not exist)
    if (!response.$metadata || response.$metadata.httpStatusCode !== 204) {
      throw new Error("S3 deletion failed");
    }

    return { success: true, message: `File ${fileName} deleted successfully` };
  } catch (error) {
    return { success: false, message: "Failed to delete file", error };
  }
};

module.exports = {
  getAwsS3Configuration,
  getSignedUrl,
  getUploadUrl,
  uploadFile,
  uploadMultipleFiles,
  deleteFile,
};
