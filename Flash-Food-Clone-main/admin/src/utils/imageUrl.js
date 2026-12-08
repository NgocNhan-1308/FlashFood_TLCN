const getImageUrl = (baseUrl, imagePath) => {
  if (!imagePath) return "";

  const image = String(imagePath).replace(/\\/g, "/");
  if (/^https?:\/\//i.test(image)) return image;

  const base = baseUrl.replace(/\/+$/, "");
  const path = image.replace(/^\/+/, "");

  if (path.startsWith("uploads/") || path.startsWith("images/")) {
    return `${base}/${path}`;
  }

  if (path.includes("/")) {
    return `${base}/uploads/${path}`;
  }

  return `${base}/images/${path}`;
};

export default getImageUrl;
