const multer = require('multer');
const path = require('path');
const fs = require('fs');

const productUploadsDir = path.join(__dirname, '../uploads/image');
fs.mkdirSync(productUploadsDir, { recursive: true });

const productStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, productUploadsDir),
  filename: (req, file, cb) => {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `product-${req.user.id}-${uniqueSuffix}${path.extname(file.originalname).toLowerCase()}`);
  }
});

const productUpload = multer({
  storage: productStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) return cb(new Error('Only image uploads are allowed'));
    cb(null, true);
  }
});

const productImagePath = (file) => `/uploads/image/${file.filename}`;

const removeProductImage = async (imagePath) => {
  if (typeof imagePath !== 'string') return;

  const isCommonUpload = imagePath.startsWith('/uploads/image/product-');
  const isLegacyUpload = imagePath.startsWith('/uploads/products/');
  if (!isCommonUpload && !isLegacyUpload) return;

  const filename = path.basename(imagePath);
  const uploadDirectory = isLegacyUpload
    ? path.join(__dirname, '../uploads/products')
    : productUploadsDir;

  await fs.promises.unlink(path.join(uploadDirectory, filename)).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
};

const removeUploadedProductFiles = async (files = {}) => {
  const uploadedFiles = Object.values(files).flat().filter(Boolean);
  await Promise.all(uploadedFiles.map((file) => removeProductImage(productImagePath(file))));
};

const cleanupFailedProductUploads = (req, res, next) => {
  let uploadsPersisted = false;
  res.locals.persistProductUploads = () => {
    uploadsPersisted = true;
  };

  res.on('finish', () => {
    if (!uploadsPersisted && res.statusCode >= 400) {
      removeUploadedProductFiles(req.files).catch((error) => {
        console.error('Error removing uploads from rejected product request:', error);
      });
    }
  });

  next();
};

module.exports = {
  cleanupFailedProductUploads,
  productUpload,
  productImagePath,
  productUploadsDir,
  removeProductImage,
  removeUploadedProductFiles
};