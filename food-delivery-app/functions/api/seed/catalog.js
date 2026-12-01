'use strict';
/**
 * Seed catalogue — Appendix A of the Tastigo spec, verbatim.
 * Prices here are RUPEES (as in the appendix); they are stored ×100 as paise.
 * Item tuple: [name, priceRupees, veg, description, emoji, bestseller]
 */

const V = true;   // veg
const N = false;  // non-veg
const B = true;   // bestseller

const TEMPLATES = {
  biryani: {
    cuisines: ['Biryani', 'Mughlai'], emoji: '🍛', color: '#b45309',
    categories: [
      { name: 'Biryani & Rice', items: [
        ['Chicken Dum Biryani', 289, N, 'Slow-cooked basmati layered with tender chicken, saffron and fried onions.', '🍛', B],
        ['Mutton Biryani', 389, N, 'Juicy mutton pieces dum-cooked with aromatic long-grain rice.', '🍖', B],
        ['Egg Biryani', 219, N, 'Fragrant biryani rice with masala-roasted boiled eggs.', '🥚'],
        ['Veg Dum Biryani', 229, V, 'Seasonal vegetables and paneer sealed and cooked on dum.', '🥘'],
        ['Chicken Fried Rice', 199, N, 'Wok-tossed rice with chicken, egg and spring onions.', '🍚'],
      ] },
      { name: 'Starters', items: [
        ['Chicken 65', 229, N, 'Crispy, fiery Chennai-style fried chicken with curry leaves.', '🍗', B],
        ['Paneer 65', 209, V, 'Spicy fried cottage cheese cubes tossed with chillies.', '🧀'],
        ['Chicken Lollipop', 249, N, 'Frenched wings, deep fried and served with schezwan dip.', '🍗'],
      ] },
      { name: 'Sides & Desserts', items: [
        ['Raita', 49, V, 'Cool curd with onion and cucumber.', '🥣'],
        ['Mirchi Ka Salan', 59, V, 'Tangy Hyderabadi chilli and peanut gravy.', '🌶️'],
        ['Double Ka Meetha', 99, V, 'Bread pudding soaked in saffron milk with dry fruits.', '🍮'],
        ['Thums Up', 60, V, '300 ml chilled bottle.', '🥤'],
      ] },
    ],
  },
  southindian: {
    cuisines: ['South Indian'], emoji: '🥞', color: '#15803d',
    categories: [
      { name: 'Tiffin', items: [
        ['Ghee Roast Dosa', 129, V, 'Paper-thin crisp dosa roasted in pure ghee, with chutneys and sambar.', '🥞', B],
        ['Masala Dosa', 109, V, 'Golden dosa stuffed with spiced potato masala.', '🥞', B],
        ['Idli (2 pcs)', 59, V, 'Soft steamed rice cakes with sambar and three chutneys.', '⚪'],
        ['Medu Vada (2 pcs)', 69, V, 'Crispy lentil doughnuts with coconut chutney.', '🍩'],
        ['Rava Kichadi', 89, V, 'Semolina cooked with vegetables, ghee and cashews.', '🥣'],
        ['Pongal', 99, V, 'Rice and moong dal tempered with pepper, cumin and ghee.', '🍲'],
      ] },
      { name: 'Meals', items: [
        ['South Indian Meals', 189, V, 'Rice, sambar, rasam, kootu, poriyal, curd, appalam and payasam.', '🍱', B],
        ['Curd Rice', 99, V, 'Creamy curd rice with pomegranate and tempering.', '🍚'],
        ['Lemon Rice', 89, V, 'Tangy rice with peanuts and curry leaves.', '🍋'],
      ] },
      { name: 'Beverages', items: [
        ['Filter Coffee', 49, V, 'Strong decoction with frothy hot milk, served in a dabara.', '☕', B],
        ['Badam Milk', 79, V, 'Warm almond milk with saffron.', '🥛'],
        ['Rose Milk', 69, V, 'Chilled milk with rose syrup.', '🌹'],
      ] },
    ],
  },
  northindian: {
    cuisines: ['North Indian', 'Punjabi'], emoji: '🍲', color: '#c2410c',
    categories: [
      { name: 'Mains', items: [
        ['Butter Chicken', 329, N, 'Tandoori chicken simmered in a rich, buttery tomato gravy.', '🍛', B],
        ['Paneer Butter Masala', 279, V, 'Soft paneer cubes in creamy makhani gravy.', '🧈', B],
        ['Dal Makhani', 229, V, 'Black lentils slow-cooked overnight with butter and cream.', '🍲'],
        ['Kadai Chicken', 309, N, 'Chicken tossed with capsicum and freshly ground kadai masala.', '🍗'],
        ['Chole Masala', 199, V, 'Punjabi-style chickpeas in a tangy spiced gravy.', '🥘'],
      ] },
      { name: 'Breads', items: [
        ['Butter Naan', 59, V, 'Leavened tandoor bread brushed with butter.', '🫓', B],
        ['Garlic Naan', 69, V, 'Naan topped with garlic and coriander.', '🫓'],
        ['Tandoori Roti', 35, V, 'Whole wheat bread from the clay oven.', '🫓'],
        ['Laccha Paratha', 65, V, 'Flaky layered whole wheat paratha.', '🫓'],
      ] },
      { name: 'Starters', items: [
        ['Paneer Tikka', 259, V, 'Char-grilled paneer marinated in spiced yogurt.', '🍢', B],
        ['Chicken Tikka', 289, N, 'Boneless chicken chunks roasted in the tandoor.', '🍢'],
        ['Hara Bhara Kebab', 199, V, 'Spinach and green pea patties, pan-fried.', '🥬'],
      ] },
    ],
  },
  pizza: {
    cuisines: ['Pizza', 'Italian'], emoji: '🍕', color: '#dc2626',
    categories: [
      { name: 'Pizzas', items: [
        ['Margherita', 249, V, 'San Marzano tomato sauce, fresh mozzarella and basil.', '🍕', B],
        ['Farmhouse', 329, V, 'Onion, capsicum, mushroom and sweet corn.', '🍕'],
        ['Pepperoni', 399, N, 'Loaded with spicy chicken pepperoni and mozzarella.', '🍕', B],
        ['Paneer Tikka Pizza', 359, V, 'Tandoori paneer, onion and mint mayo drizzle.', '🍕'],
        ['BBQ Chicken', 389, N, 'Smoky BBQ chicken, red onion and jalapeños.', '🍕'],
      ] },
      { name: 'Sides', items: [
        ['Garlic Breadsticks', 129, V, 'Freshly baked with garlic butter and herbs.', '🥖', B],
        ['Cheesy Dip', 39, V, 'Creamy cheese dip.', '🧀'],
        ['Peri Peri Fries', 119, V, 'Crispy fries dusted with peri peri.', '🍟'],
      ] },
      { name: 'Desserts & Drinks', items: [
        ['Choco Lava Cake', 109, V, 'Warm cake with a molten chocolate centre.', '🍫', B],
        ['Coke (500 ml)', 70, V, 'Chilled bottle.', '🥤'],
      ] },
    ],
  },
  burger: {
    cuisines: ['Burgers', 'American'], emoji: '🍔', color: '#ca8a04',
    categories: [
      { name: 'Burgers', items: [
        ['Classic Chicken Burger', 189, N, 'Crispy chicken patty, lettuce and house mayo.', '🍔', B],
        ['Double Smash Burger', 269, N, 'Two smashed chicken patties, cheddar and caramelised onion.', '🍔', B],
        ['Veg Crunch Burger', 149, V, 'Crunchy veg patty with tangy tomato relish.', '🍔'],
        ['Paneer Royale Burger', 199, V, 'Grilled paneer slab with peri peri mayo.', '🍔'],
      ] },
      { name: 'Sides', items: [
        ['Salted Fries', 99, V, 'Golden fries with sea salt.', '🍟'],
        ['Chicken Nuggets (6 pcs)', 159, N, 'Crispy bite-sized nuggets with dip.', '🍗'],
        ['Onion Rings', 119, V, 'Beer-battered onion rings.', '🧅'],
      ] },
      { name: 'Shakes', items: [
        ['Oreo Shake', 169, V, 'Thick shake blended with Oreo cookies.', '🥤', B],
        ['Strawberry Shake', 149, V, 'Made with real strawberries.', '🍓'],
        ['Cold Coffee', 139, V, 'Creamy iced coffee.', '🧋'],
      ] },
    ],
  },
  chinese: {
    cuisines: ['Chinese', 'Asian'], emoji: '🍜', color: '#b91c1c',
    categories: [
      { name: 'Noodles & Rice', items: [
        ['Hakka Noodles (Veg)', 179, V, 'Wok-tossed noodles with crunchy vegetables.', '🍜', B],
        ['Chicken Schezwan Noodles', 219, N, 'Spicy noodles in fiery schezwan sauce.', '🍜', B],
        ['Egg Fried Rice', 189, N, 'Classic fried rice with scrambled egg.', '🍚'],
        ['Veg Fried Rice', 169, V, 'Fried rice with spring onion and veggies.', '🍚'],
      ] },
      { name: 'Starters', items: [
        ['Chilli Chicken', 249, N, 'Crispy chicken tossed with peppers and soy-chilli sauce.', '🌶️', B],
        ['Gobi Manchurian', 179, V, 'Cauliflower florets in a tangy Manchurian sauce.', '🥦'],
        ['Chicken Momos (6 pcs)', 169, N, 'Steamed dumplings with red chilli chutney.', '🥟'],
        ['Veg Spring Rolls', 149, V, 'Crispy rolls stuffed with vegetables.', '🥢'],
      ] },
      { name: 'Soups', items: [
        ['Hot & Sour Soup', 119, V, 'Spicy, tangy and loaded with veggies.', '🍲'],
        ['Chicken Manchow Soup', 139, N, 'Topped with crispy fried noodles.', '🍲'],
      ] },
    ],
  },
  desserts: {
    cuisines: ['Desserts', 'Ice Cream'], emoji: '🍨', color: '#db2777',
    categories: [
      { name: 'Ice Creams', items: [
        ['Belgian Chocolate Scoop', 129, V, 'Rich dark chocolate ice cream.', '🍨', B],
        ['Tender Coconut Scoop', 119, V, 'Made with fresh tender coconut.', '🥥', B],
        ['Alphonso Mango Scoop', 119, V, 'Seasonal Ratnagiri mango.', '🥭'],
        ['Sundae Supreme', 219, V, 'Three scoops, hot fudge, nuts and a cherry.', '🍨'],
      ] },
      { name: 'Cakes & More', items: [
        ['Red Velvet Pastry', 139, V, 'Moist red velvet with cream cheese frosting.', '🍰'],
        ['Chocolate Brownie', 119, V, 'Fudgy walnut brownie.', '🍫', B],
        ['Waffle with Nutella', 179, V, 'Crisp Belgian waffle loaded with Nutella.', '🧇'],
      ] },
    ],
  },
  sweets: {
    cuisines: ['Sweets', 'Snacks'], emoji: '🍬', color: '#d97706',
    categories: [
      { name: 'Sweets', items: [
        ['Mysore Pak (250 g)', 199, V, 'Melt-in-the-mouth ghee Mysore pak.', '🟨', B],
        ['Gulab Jamun (2 pcs)', 79, V, 'Soft khoya dumplings in rose-cardamom syrup.', '🟤', B],
        ['Kaju Katli (250 g)', 299, V, 'Classic cashew fudge with silver leaf.', '💠'],
        ['Rasmalai (2 pcs)', 119, V, 'Chenna discs in saffron-pistachio milk.', '🍮'],
        ['Jalebi (200 g)', 99, V, 'Crisp, syrupy spirals fried in ghee.', '🌀'],
      ] },
      { name: 'Savouries', items: [
        ['Samosa (2 pcs)', 49, V, 'Flaky pastry with spiced potato filling.', '🥟'],
        ['Mixture (200 g)', 79, V, 'Crunchy South Indian namkeen.', '🥜'],
        ['Masala Chai', 39, V, 'Ginger-cardamom tea.', '☕'],
      ] },
    ],
  },
  healthy: {
    cuisines: ['Healthy', 'Salads'], emoji: '🥗', color: '#16a34a',
    categories: [
      { name: 'Bowls', items: [
        ['Grilled Chicken Bowl', 299, N, 'Herb chicken, brown rice, greens and tahini.', '🥗', B],
        ['Paneer Protein Bowl', 279, V, 'Grilled paneer, quinoa, chickpeas and veggies.', '🥙', B],
        ['Falafel Hummus Bowl', 259, V, 'Falafel, hummus, pita and pickled onions.', '🧆'],
        ['Egg White Bowl', 229, N, 'Scrambled egg whites, sautéed veggies and millet.', '🍳'],
      ] },
      { name: 'Salads & Juices', items: [
        ['Greek Salad', 199, V, 'Cucumber, tomato, olives and feta.', '🥗'],
        ['Fruit Bowl', 149, V, 'Seasonal cut fruits.', '🍉'],
        ['ABC Juice', 129, V, 'Apple, beetroot and carrot, cold pressed.', '🧃', B],
        ['Green Detox Juice', 139, V, 'Spinach, cucumber, apple and mint.', '🥒'],
      ] },
    ],
  },
  rolls: {
    cuisines: ['Rolls', 'Kebabs'], emoji: '🌯', color: '#9a3412',
    categories: [
      { name: 'Rolls', items: [
        ['Chicken Tikka Roll', 169, N, 'Smoky chicken tikka wrapped in a flaky paratha.', '🌯', B],
        ['Paneer Tikka Roll', 149, V, 'Grilled paneer with onion and mint chutney.', '🌯', B],
        ['Egg Roll', 109, N, 'Kolkata-style egg-coated paratha roll.', '🌯'],
        ['Mutton Seekh Roll', 209, N, 'Juicy mutton seekh kebab with onions.', '🌯'],
      ] },
      { name: 'Kebabs', items: [
        ['Chicken Seekh Kebab', 239, N, 'Minced chicken skewers off the grill.', '🍢'],
        ['Tandoori Chicken (Half)', 279, N, 'Classic tandoori chicken.', '🍗', B],
        ['Malai Soya Chaap', 199, V, 'Creamy, mildly spiced soya chaap.', '🍢'],
      ] },
      { name: 'Drinks', items: [
        ['Sweet Lassi', 79, V, 'Thick Punjabi lassi.', '🥛'],
        ['Lime Soda', 59, V, 'Sweet or salted.', '🍋'],
      ] },
    ],
  },
  seafood: {
    cuisines: ['Seafood', 'Chettinad'], emoji: '🐟', color: '#0369a1',
    categories: [
      { name: 'Chennai Specials', items: [
        ['Vanjaram Fish Fry', 349, N, 'Seer fish slice marinated in Chettinad masala, pan-fried.', '🐟', B],
        ['Prawn Thokku', 329, N, 'Prawns in a thick, spicy onion-tomato masala.', '🦐', B],
        ['Nethili Fry', 229, N, 'Crispy fried anchovies.', '🐟'],
        ['Crab Masala', 399, N, 'Fresh crab in pepper-forward gravy.', '🦀'],
      ] },
      { name: 'Meals & Curries', items: [
        ['Fish Curry Meals', 249, N, 'Rice with tangy Chennai meen kuzhambu and sides.', '🍱', B],
        ['Squid Pepper Fry', 289, N, 'Tender squid rings with crushed pepper.', '🦑'],
        ['Parotta (2 pcs)', 59, V, 'Flaky layered parotta.', '🫓'],
        ['Veg Kurma', 149, V, 'Mixed vegetable kurma for parotta.', '🥘'],
      ] },
    ],
  },
  cafe: {
    cuisines: ['Cafe', 'Beverages'], emoji: '☕', color: '#78350f',
    categories: [
      { name: 'Coffee', items: [
        ['Cappuccino', 159, V, 'Double shot with velvety foam.', '☕', B],
        ['Caramel Latte', 189, V, 'Espresso, steamed milk and caramel.', '☕'],
        ['Iced Americano', 149, V, 'Espresso over ice.', '🧊'],
        ['Hot Chocolate', 179, V, 'Rich Belgian cocoa.', '🍫'],
      ] },
      { name: 'Bites', items: [
        ['Chicken Club Sandwich', 249, N, 'Triple-decker with chicken, egg and lettuce.', '🥪', B],
        ['Veg Grilled Sandwich', 169, V, 'Cheese, tomato and cucumber, grilled.', '🥪'],
        ['Butter Croissant', 129, V, 'Flaky, all-butter croissant.', '🥐', B],
        ['Pasta Arrabbiata', 239, V, 'Penne in spicy tomato sauce.', '🍝'],
        ['Blueberry Muffin', 119, V, 'Bursting with blueberries.', '🧁'],
      ] },
    ],
  },
};

// Normalise item tuples into objects (price kept in rupees here).
for (const t of Object.values(TEMPLATES)) {
  for (const c of t.categories) {
    c.items = c.items.map(([name, price, veg, description, emoji, best]) => ({
      name, price, veg: !!veg, description, emoji, bestseller: !!best,
    }));
  }
}

// A2. Chennai areas
const AREAS = {
  'T. Nagar': [13.0418, 80.2341],
  'Adyar': [13.0063, 80.2574],
  'Anna Nagar': [13.085, 80.2101],
  'Velachery': [12.9815, 80.218],
  'Nungambakkam': [13.0569, 80.2425],
  'Mylapore': [13.0339, 80.2619],
  'Sholinganallur': [12.901, 80.2279],
  'Guindy': [13.0067, 80.2206],
  'Besant Nagar': [13.0003, 80.2667],
  'Alwarpet': [13.0339, 80.253],
  'Kodambakkam': [13.0521, 80.2255],
  'Egmore': [13.0732, 80.2609],
};

// A3. Restaurants (20). cost = rupees for two; offer '' where the appendix shows '—'.
const R = (name, template, cuisines, area, emoji, color, rating, ratingCount, prepMin, cost, veg, offer, promoted) =>
  ({ name, template, cuisines, area, emoji, color, rating, rating_count: ratingCount, delivery_min: prepMin, cost_for_two: cost, is_veg: veg, offer_text: offer, promoted });

const RESTAURANTS = [
  R('Dum Pukht Biryani House', 'biryani', ['Biryani', 'Mughlai', 'Hyderabadi'], 'Adyar', '🍛', '#b45309', 4.4, 5200, 28, 500, false, '₹100 OFF ABOVE ₹599', true),
  R('Ambur Star Biryani', 'biryani', ['Biryani', 'South Indian'], 'T. Nagar', '🍗', '#92400e', 4.2, 8900, 25, 400, false, '20% OFF UPTO ₹50', false),
  R('Murugan Tiffin Centre', 'southindian', ['South Indian', 'Tiffin'], 'Mylapore', '🥞', '#15803d', 4.6, 12400, 15, 250, true, '', true),
  R('Filter Kaapi & Co.', 'southindian', ['South Indian', 'Beverages'], 'Besant Nagar', '☕', '#166534', 4.5, 3100, 12, 200, true, 'FREE FILTER COFFEE ABOVE ₹299', false),
  R('Saravana Meals Express', 'southindian', ['South Indian', 'Meals'], 'Velachery', '🍱', '#65a30d', 4.3, 6700, 18, 300, true, '', false),
  R('Punjabi Tadka', 'northindian', ['North Indian', 'Punjabi'], 'Anna Nagar', '🍲', '#c2410c', 4.1, 2800, 30, 600, false, '15% OFF UPTO ₹80', false),
  R('Royal Darbar', 'northindian', ['North Indian', 'Mughlai', 'Tandoor'], 'Nungambakkam', '👑', '#9f1239', 4.4, 4100, 32, 800, false, '₹125 OFF ABOVE ₹699', true),
  R('Slice Society Pizzeria', 'pizza', ['Pizza', 'Italian'], 'Alwarpet', '🍕', '#dc2626', 4.3, 3600, 26, 650, false, 'BUY 1 GET 1 ON MEDIUMS', false),
  R('Napoli Oven', 'pizza', ['Pizza', 'Italian', 'Pasta'], 'Sholinganallur', '🍕', '#b91c1c', 4.2, 1900, 28, 700, false, '', false),
  R('Burger Barn', 'burger', ['Burgers', 'American', 'Fast Food'], 'Guindy', '🍔', '#ca8a04', 4, 5400, 20, 450, false, '₹60 OFF ABOVE ₹349', false),
  R('Wok This Way', 'chinese', ['Chinese', 'Asian'], 'Kodambakkam', '🍜', '#b91c1c', 4.1, 2300, 24, 500, false, '', false),
  R('Dragon Bowl', 'chinese', ['Chinese', 'Thai'], 'Velachery', '🥡', '#991b1b', 4.3, 3300, 26, 550, false, '20% OFF UPTO ₹100', true),
  R('Sweet Tooth Creamery', 'desserts', ['Desserts', 'Ice Cream'], 'Besant Nagar', '🍨', '#db2777', 4.7, 7800, 14, 300, true, 'FLAT ₹50 OFF', false),
  R('Mithai Mahal', 'sweets', ['Sweets', 'Snacks'], 'T. Nagar', '🍬', '#d97706', 4.5, 9600, 16, 350, true, '', false),
  R('Green Bowl Kitchen', 'healthy', ['Healthy', 'Salads', 'Juices'], 'Nungambakkam', '🥗', '#16a34a', 4.4, 1700, 18, 550, false, '10% OFF ON ALL BOWLS', false),
  R('Roll Republic', 'rolls', ['Rolls', 'Kebabs', 'North Indian'], 'Anna Nagar', '🌯', '#9a3412', 4.2, 4200, 20, 350, false, '', false),
  R('Marina Catch', 'seafood', ['Seafood', 'Chettinad', 'South Indian'], 'Mylapore', '🐟', '#0369a1', 4.4, 3900, 30, 700, false, '₹75 OFF ABOVE ₹499', true),
  R('Brew & Bites Café', 'cafe', ['Cafe', 'Beverages', 'Continental'], 'Adyar', '☕', '#78350f', 4.3, 2600, 15, 500, false, '', false),
  R('Kodambakkam Kebab Corner', 'rolls', ['Kebabs', 'Mughlai'], 'Kodambakkam', '🍢', '#7c2d12', 4.1, 2100, 25, 450, false, '20% OFF UPTO ₹60', false),
  R('Egmore Meals Hub', 'southindian', ['South Indian', 'Meals', 'Chettinad'], 'Egmore', '🍛', '#4d7c0f', 4.2, 5100, 17, 280, true, '', false),
];

// A4. Coupons (rupee amounts; converted to paise by toPaise helpers below).
const COUPONS = [
  { code: 'WELCOME50', description: '50% off up to ₹100 on orders above ₹149', kind: 'percent', value: 50, min_order: 149, max_discount: 100 },
  { code: 'FLAT75', description: 'Flat ₹75 off on orders above ₹399', kind: 'flat', value: 75, min_order: 399, max_discount: 0 },
  { code: 'PARTY20', description: '20% off up to ₹150 on orders above ₹699', kind: 'percent', value: 20, min_order: 699, max_discount: 150 },
  { code: 'TREAT30', description: '30% off up to ₹60 on orders above ₹199', kind: 'percent', value: 30, min_order: 199, max_discount: 60 },
];

// A5. Generated-shop names (for top-ups)
const GENERATED_SHOPS = [
  { name: 'Spice Route Kitchen', template: 'northindian' },
  { name: 'Dosa Corner', template: 'southindian' },
  { name: 'Burger Lab', template: 'burger' },
  { name: 'Biryani Junction', template: 'biryani' },
  { name: 'The Pizza Project', template: 'pizza' },
  { name: 'Noodle Nation', template: 'chinese' },
  { name: 'Scoops & Smiles', template: 'desserts' },
  { name: 'Annapoorna Sweets', template: 'sweets' },
  { name: 'Fit Fuel Bowls', template: 'healthy' },
  { name: 'Wrap It Up', template: 'rolls' },
  { name: 'Coastal Curry House', template: 'seafood' },
  { name: 'Bean There Café', template: 'cafe' },
  { name: 'Idli Factory', template: 'southindian' },
  { name: 'Tandoor Tales', template: 'northindian' },
];

/** FNV-1a 32-bit hash (unsigned). */
function fnv1a(str) {
  let h = 0x811c9dc5;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** slug = lowercase name, & -> and, non-alphanumerics -> '-' */
function slugify(name) {
  return String(name)
    .toLowerCase()
    .replace(/&/g, 'and')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Deterministic ±0.006° jitter from the FNV-1a hash of the name. */
function jitter(name) {
  const h = fnv1a(name);
  const a = (h & 0xffff) / 0xffff;           // 0..1
  const b = ((h >>> 16) & 0xffff) / 0xffff;  // 0..1
  return [Number(((a * 2 - 1) * 0.006).toFixed(6)), Number(((b * 2 - 1) * 0.006).toFixed(6))];
}

/** Restaurant rows ready for insert (money in paise, emoji still raw — encode before storing). */
function seedRestaurants() {
  return RESTAURANTS.map((r) => {
    const [lat0, lng0] = AREAS[r.area];
    const [dLat, dLng] = jitter(r.name);
    return {
      template: r.template,
      priceFactor: 1,
      row: {
        name: r.name,
        slug: slugify(r.name),
        cuisines: r.cuisines,
        emoji: r.emoji,
        color: r.color,
        rating: r.rating,
        rating_count: r.rating_count,
        delivery_min: r.delivery_min,
        cost_for_two: r.cost_for_two * 100,
        lat: Number((lat0 + dLat).toFixed(6)),
        lng: Number((lng0 + dLng).toFixed(6)),
        area: r.area,
        address: `${r.area}, Chennai`,
        is_veg: r.is_veg ? 1 : 0,
        is_open: 1,
        offer_text: r.offer_text,
        promoted: r.promoted ? 1 : 0,
      },
    };
  });
}

function seedCoupons() {
  return COUPONS.map((c) => ({
    code: c.code,
    description: c.description,
    kind: c.kind,
    value: c.kind === 'flat' ? c.value * 100 : c.value,
    min_order: c.min_order * 100,
    max_discount: c.max_discount * 100,
    active: 1,
  }));
}

module.exports = {
  TEMPLATES, AREAS, RESTAURANTS, COUPONS, GENERATED_SHOPS,
  fnv1a, slugify, jitter, seedRestaurants, seedCoupons,
};
