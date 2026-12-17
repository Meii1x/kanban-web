// src/search.js  เทียบคำค้นกับข้อความ: ไม่สนตัวพิมพ์เล็กใหญ่และช่องว่างหัวท้าย
// NFKC ทำให้สระอำที่พิมพ์คนละแบบเทียบกันได้
const clean = (s) => (s ?? "").normalize("NFKC").toLowerCase();

export const matches = (text, query) => clean(text).includes(clean(query).trim());
