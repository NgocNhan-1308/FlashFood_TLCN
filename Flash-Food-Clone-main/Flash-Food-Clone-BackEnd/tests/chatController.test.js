import test from "node:test";
import assert from "node:assert/strict";
import {
  getNearbyFoodRecommendations,
  getFoodRecommendations,
  isNearbySearch,
  parsePriceFilter,
} from "../controllers/chatController.js";

test("parsePriceFilter handles Vietnamese amount formats and bounds", () => {
  assert.deepEqual(parsePriceFilter("món dưới 50.000đ"), {
    operator: "$lt",
    value: 50000,
  });
  assert.deepEqual(parsePriceFilter("món tối đa 50k"), {
    operator: "$lte",
    value: 50000,
  });
  assert.deepEqual(parsePriceFilter("món trên 25 nghìn"), {
    operator: "$gt",
    value: 25000,
  });
  assert.deepEqual(parsePriceFilter("món từ 1 triệu"), {
    operator: "$gte",
    value: 1000000,
  });
  assert.equal(parsePriceFilter("tìm món phở"), null);
});
test("price recommendations only return foods matching the requested bound", () => {
  const foods = [
    { _id: "cheap", name: "Món rẻ", price: 40000, image: "cheap.png" },
    { _id: "at-limit", name: "Đúng mức giá", price: 50000, image: "limit.png" },
  ];
  const filter = parsePriceFilter("món dưới 50000");

  assert.deepEqual(getFoodRecommendations("món dưới 50000", foods, filter), [
    {
      id: "cheap",
      name: "Món rẻ",
      price: 40000,
      image: "cheap.png",
    },
  ]);
});

test("nearby searches rank geocoded food locations and avoid duplicate locations", () => {
  assert.equal(isNearbySearch("gần tôi nhất"), true);

  const recommendations = getNearbyFoodRecommendations(
    [
      {
        _id: "far",
        name: "Quán xa",
        price: 50000,
        image: "far.png",
        address: "Quận 9",
        latitude: 10.9,
        longitude: 106.77,
      },
      {
        _id: "near",
        name: "Quán gần",
        price: 40000,
        image: "near.png",
        address: "Thủ Đức",
        latitude: 10.851,
        longitude: 106.77,
      },
      {
        _id: "same-location",
        name: "Món khác cùng quán",
        price: 45000,
        image: "same.png",
        address: "Thủ Đức",
        latitude: 10.851,
        longitude: 106.77,
      },
      {
        _id: "no-location",
        name: "Chưa có tọa độ",
        price: 30000,
        image: "none.png",
        latitude: null,
        longitude: null,
      },
    ],
    { latitude: 10.85, longitude: 106.77 },
  );

  assert.deepEqual(
    recommendations.map(({ id }) => id),
    ["near", "far"],
  );
  assert.equal(recommendations[0].distanceKm, 0.1);
  assert.equal(recommendations[0].address, "Thủ Đức");
});
