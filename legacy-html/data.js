/* Smart Canteen — data.js
   Menu catalogue. Edit prices/items here; the whole UI reads from these arrays. */

window.CANTEEN_DATA = {
  currency: "₹",
  taxRate: 0.05,
  categories: [
    { id: "all",      name: "All",       icon: "✨" },
    { id: "breakfast", name: "Breakfast", icon: "🌅" },
    { id: "meals",     name: "Meals",     icon: "🍛" },
    { id: "snacks",    name: "Snacks",    icon: "🥟" },
    { id: "beverages", name: "Beverages", icon: "☕" },
    { id: "desserts",  name: "Desserts",  icon: "🍮" }
  ],
  items: [
    // ---------- Breakfast ----------
    {
      id: "masala-dosa", name: "Masala Dosa", category: "breakfast", price: 70,
      emoji: "🥞", art: ["#fff0d6", "#ffd6a5"], veg: true, hot: true,
      desc: "Crisp rice crepe with spiced potato filling, coconut chutney and sambar.",
      kcal: 320, time: "8 min"
    },
    {
      id: "idli-vada", name: "Idli Vada Combo", category: "breakfast", price: 50,
      emoji: "🍥", art: ["#eef7ff", "#cfe4fb"], veg: true, hot: false,
      desc: "Two soft idlis and one medu vada with sambar and podi.",
      kcal: 280, time: "5 min"
    },
    {
      id: "poha", name: "Kanda Poha", category: "breakfast", price: 35,
      emoji: "🍚", art: ["#fff8dc", "#fde68a"], veg: true, hot: false,
      desc: "Flattened rice with onion, peanuts, curry leaves and a lemon wedge.",
      kcal: 210, time: "4 min"
    },
    {
      id: "puri-bhaji", name: "Puri Bhaji", category: "breakfast", price: 60,
      emoji: "🥘", art: ["#fff1e6", "#fcd0b4"], veg: true, hot: false,
      desc: "Two fluffy puris with home-style potato bhaji and pickle.",
      kcal: 390, time: "9 min"
    },
    {
      id: "egg-bhurji", name: "Egg Bhurji Toast", category: "breakfast", price: 65,
      emoji: "🍳", art: ["#fff7ed", "#fed7aa"], veg: false, hot: true,
      desc: "Masala scrambled eggs with buttered toast on the side.",
      kcal: 340, time: "7 min"
    },

    // ---------- Meals ----------
    {
      id: "veg-thali", name: "Veg Thali", category: "meals", price: 120,
      emoji: "🍛", art: ["#f0fdf4", "#bbf7d0"], veg: true, hot: true,
      desc: "Two rotis, dal, seasonal sabzi, rice, salad, papad and a sweet.",
      kcal: 620, time: "12 min"
    },
    {
      id: "chicken-biryani", name: "Chicken Biryani", category: "meals", price: 180,
      emoji: "🍗", art: ["#fff7e6", "#fcd9a0"], veg: false, hot: true,
      desc: "Long-grain dum biryani with raita, mirchi ka salan and boiled egg.",
      kcal: 710, time: "15 min"
    },
    {
      id: "paneer-butter", name: "Paneer Butter Masala + Rice", category: "meals", price: 150,
      emoji: "🧀", art: ["#fff1f2", "#fecdd3"], veg: true, hot: true,
      desc: "Creamy tomato-cashew paneer curry served with jeera rice.",
      kcal: 580, time: "12 min"
    },
    {
      id: "rajma-chawal", name: "Rajma Chawal", category: "meals", price: 95,
      emoji: "🍲", art: ["#fef2f2", "#fecaca"], veg: true, hot: false,
      desc: "Slow-cooked kidney bean curry over steamed rice with onion salad.",
      kcal: 520, time: "10 min"
    },
    {
      id: "chole-bhature", name: "Chole Bhature", category: "meals", price: 110,
      emoji: "🫓", art: ["#fffbeb", "#fde68a"], veg: true, hot: true,
      desc: "Spicy chickpea curry with two puffed bhature and pickled onion.",
      kcal: 650, time: "12 min"
    },

    // ---------- Snacks ----------
    {
      id: "samosa", name: "Samosa (2 pcs)", category: "snacks", price: 30,
      emoji: "🥟", art: ["#fff7e6", "#fcd9a0"], veg: true, hot: false,
      desc: "Golden fried samosas with spiced potato-peas filling and tamarind chutney.",
      kcal: 260, time: "3 min"
    },
    {
      id: "veg-sandwich", name: "Grilled Veg Sandwich", category: "snacks", price: 55,
      emoji: "🥪", art: ["#f0fdf4", "#bbf7d0"], veg: true, hot: false,
      desc: "Grilled sandwich with cheese, cucumber, tomato and mint chutney.",
      kcal: 300, time: "6 min"
    },
    {
      id: "masala-maggi", name: "Masala Maggi", category: "snacks", price: 40,
      emoji: "🍜", art: ["#fffbeb", "#fde68a"], veg: true, hot: true,
      desc: "Extra-masala noodles tossed with onion, tomato and coriander.",
      kcal: 290, time: "5 min"
    },
    {
      id: "chicken-roll", name: "Chicken Kathi Roll", category: "snacks", price: 90,
      emoji: "🌯", art: ["#fff1e6", "#fcd0b4"], veg: false, hot: true,
      desc: "Flaky paratha wrap with tandoori chicken, onions and chilli chutney.",
      kcal: 430, time: "8 min"
    },

    // ---------- Beverages ----------
    {
      id: "filter-coffee", name: "Filter Coffee", category: "beverages", price: 25,
      emoji: "☕", art: ["#f5f0e8", "#d6c4aa"], veg: true, hot: true,
      desc: "Strong South Indian filter decoction with frothy hot milk.",
      kcal: 90, time: "3 min"
    },
    {
      id: "masala-chai", name: "Masala Chai", category: "beverages", price: 20,
      emoji: "🍵", art: ["#fff7ed", "#fed7aa"], veg: true, hot: true,
      desc: "Ginger-cardamom tea brewed in milk, served piping hot.",
      kcal: 80, time: "3 min"
    },
    {
      id: "cold-coffee", name: "Cold Coffee", category: "beverages", price: 60,
      emoji: "🥤", art: ["#f5f0e8", "#cbb69b"], veg: true, hot: false,
      desc: "Thick blended coffee with milk, ice and a chocolate drizzle.",
      kcal: 180, time: "4 min"
    },
    {
      id: "lassi", name: "Sweet Lassi", category: "beverages", price: 45,
      emoji: "🥛", art: ["#f8fbff", "#dbeafe"], veg: true, hot: false,
      desc: "Chilled thick yoghurt drink whisked with sugar and a hint of cardamom.",
      kcal: 160, time: "3 min"
    },
    {
      id: "fresh-lime", name: "Fresh Lime Soda", category: "beverages", price: 35,
      emoji: "🍋", art: ["#fefce8", "#fde68a"], veg: true, hot: false,
      desc: "Sparkling lime soda, sweet or salted — tell us in the notes.",
      kcal: 70, time: "2 min"
    },

    // ---------- Desserts ----------
    {
      id: "gulab-jamun", name: "Gulab Jamun (2 pcs)", category: "desserts", price: 40,
      emoji: "🍮", art: ["#fff1e6", "#fcd0b4"], veg: true, hot: false,
      desc: "Warm milk-dough dumplings soaked in cardamom-saffron syrup.",
      kcal: 240, time: "3 min"
    },
    {
      id: "gajar-halwa", name: "Gajar Halwa", category: "desserts", price: 55,
      emoji: "🥕", art: ["#fff7ed", "#fdba74"], veg: true, hot: false,
      desc: "Slow-cooked carrot halwa with ghee, milk and crunchy nuts.",
      kcal: 260, time: "4 min"
    },
    {
      id: "choco-brownie", name: "Choco Lava Brownie", category: "desserts", price: 75,
      emoji: "🍫", art: ["#f5f0e8", "#c9a98a"], veg: true, hot: true,
      desc: "Warm fudgy brownie with a molten chocolate centre.",
      kcal: 310, time: "6 min"
    },
    {
      id: "fruit-custard", name: "Fruit Custard", category: "desserts", price: 50,
      emoji: "🍨", art: ["#fefce8", "#fef08a"], veg: true, hot: false,
      desc: "Chilled vanilla custard with seasonal fruit and tutti-frutti.",
      kcal: 170, time: "2 min"
    }
  ]
};
