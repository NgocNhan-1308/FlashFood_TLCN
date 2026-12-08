const firstAddressPart = (...values) =>
  values.find((value) =>
    (typeof value === "string" && value.trim()) || typeof value === "number"
  )?.toString().trim() || "";

export const hasStreetAddressParts = (value = {}) => {
  const address = value && typeof value === "object" ? value : {};
  return Boolean(
    firstAddressPart(
      address.house_number,
      address.housenumber,
      address.road,
      address.street,
      address.pedestrian,
      address.residential,
      address.path,
      address.footway,
    ),
  );
};

export const formatVietnameseAddress = (value = {}) => {
  const address = value && typeof value === "object" ? value : {};
  const parts = [
    firstAddressPart(address.house_number, address.housenumber),
    firstAddressPart(
      address.road,
      address.street,
      address.pedestrian,
      address.residential,
      address.path,
      address.footway,
    ),
    firstAddressPart(
      address.suburb,
      address.ward,
      address.city_ward,
      address.quarter,
      address.neighbourhood,
      address.neighborhood,
      address.city_block,
      address.village,
      address.hamlet,
    ),
    firstAddressPart(address.city_district, address.district, address.county),
    firstAddressPart(address.city, address.town, address.municipality, address.state),
  ];

  return parts.filter((part, index) =>
    part &&
    parts.findIndex((other) => other.toLocaleLowerCase() === part.toLocaleLowerCase()) === index
  ).join(", ");
};

export const isCoordinateAddress = (value) =>
  /^(?:(?:đang xác định địa chỉ|vị trí bản đồ|vị trí hiện tại)\s*:?\s*)?\(?\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*\)?$/i
    .test(String(value || "").trim());
