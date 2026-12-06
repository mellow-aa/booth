// ================================================================
//  EDIT THIS FILE BEFORE YOU SEND MOM THE LINK
//
//  - price: dollars each (3 means $3.00, 2.5 means $2.50)
//  - have:  how many she has right now
//  - Add more lines for keychains, wristlets, car charms, badge reels.
//    Copy any line, change the words, keep the commas.
//
//  This is only the STARTING list. Once Mom opens the app, her phone
//  keeps its own copy, and changing this file later will NOT change
//  her items. After that, use the Setup screen in the app instead.
// ================================================================

window.TRACKER_CONFIG = {
  helperName: "Joseph",   // shown in messages like "Ask Joseph"
  setupPin: "1234",       // 4-digit PIN for the Setup screen (she can change it in the app)

  // Categories she can pick when adding items, in the order they show up.
  categories: ["Keychains", "Wristlets", "Car charms", "Pens", "Badge reels"],

  items: [
    { category: "Pens", name: "Sarcasm",                  price: 0, have: 128 },
    { category: "Pens", name: "Religious / motivation",   price: 0, have: 40 },
    { category: "Pens", name: "Bling",                    price: 0, have: 23 },
    { category: "Pens", name: "Medical / teacher",        price: 0, have: 44 },
    { category: "Pens", name: "Sports",                   price: 0, have: 10 },
    { category: "Pens", name: "Mom / friends",            price: 0, have: 15 },
    { category: "Pens", name: "Hispanic",                 price: 0, have: 19 },
    { category: "Pens", name: "Western",                  price: 0, have: 30 },
    { category: "Pens", name: "Kids",                     price: 0, have: 186 },
    { category: "Pens", name: "Christmas",                price: 0, have: 116 },

    // Examples, delete the // at the start of a line to use it:
    // { category: "Keychains",   name: "Keychain",   price: 0, have: 0 },
    // { category: "Wristlets",   name: "Wristlet",   price: 0, have: 0 },
    // { category: "Car charms",  name: "Car charm",  price: 0, have: 0 },
    // { category: "Badge reels", name: "Badge reel", price: 0, have: 0 },
  ]
};
