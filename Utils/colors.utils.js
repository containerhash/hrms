const getRandomHexColor = () => {
  // Generate a random number between 0 and 16777215 (2^24 - 1)
  const randomColor = Math.floor(Math.random() * 16777215).toString(16);

  // Ensure the hex color has 6 digits by padding with zeros if needed
  return "#" + "0".repeat(6 - randomColor.length) + randomColor;
};
module.exports = { getRandomHexColor };
