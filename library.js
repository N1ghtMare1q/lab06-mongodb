const library = db.getSiblingDB("library");

function verify(condition, message) {
    if (!condition) throw new Error(message);
}

function section(name, value) {
    print("\n=== " + name + " ===");
    printjson(value);
}

const titles = [
    ["Тарас Шевченко", "Кобзар", 1840, 238, "Поезія", ["поезія", "класика"], "Українська поезія та історична пам’ять"],
    ["Леся Українка", "Лісова пісня", 1911, 160, "Драматургія", ["драма", "фентезі"], "Ліс, Мавка та волинські легенди"],
    ["Іван Франко", "Захар Беркут", 1883, 192, "Проза", ["повість", "історія"], "Карпати, громада та оборона долини"],
    ["Іван Котляревський", "Енеїда", 1798, 256, "Поезія", ["поема", "сатира"], "Пригоди Енея та його товаришів"],
    ["Михайло Коцюбинський", "Тіні забутих предків", 1911, 112, "Проза", ["повість", "класика"], "Карпати, гуцульська культура та кохання"],
    ["Валер’ян Підмогильний", "Місто", 1928, 288, "Проза", ["роман", "місто"], "Київ і пошуки свого місця у місті"],
    ["Іван Багряний", "Тигролови", 1944, 320, "Проза", ["роман", "пригоди"], "Тайга, втеча та боротьба за свободу"],
    ["Ліна Костенко", "Маруся Чурай", 1979, 224, "Поезія", ["роман у віршах", "історія"], "Історія, пісня та доля Марусі"],
    ["Всеволод Нестайко", "Тореадори з Васюківки", 1964, 352, "Дитяча література", ["пригоди", "гумор"], "Пригоди двох друзів у селі"],
    ["Ольга Кобилянська", "Земля", 1902, 304, "Проза", ["повість", "психологія"], "Родина, земля та складні стосунки"],
];
const birthYears = [1814, 1871, 1856, 1769, 1864, 1901, 1906, 1930, 1930, 1863];

const authors = titles.map((item, i) => ({
    _id: i + 1, name: item[0], biography: {birthYear: birthYears[i], country: "Україна"},
    fields: [...item[5]],
}));

const books = titles.map((item, i) => ({
    _id: i + 1, authorId: i + 1, title: item[1], publicationYear: item[2],
    pages: item[3], category: item[4], genres: item[5], description: item[6],
    isbn: "LIB-" + String(i + 1).padStart(3, "0"), available: i !== 9,
    edition: {language: "uk", format: i % 2 === 0 ? "paper" : "ebook"},
    ratings: [{userId: i + 1, score: 3 + i % 3, date: new Date("2026-01-15")}],
}));

const users = titles.map((item, i) => ({
    _id: i + 1, username: "reader" + (i + 1),
    profile: {email: "reader" + (i + 1) + "@example.com", city: i % 2 ? "Львів" : "Київ"},
    preferredGenres: item[5], borrowedBooks: i % 2 ? [{bookId: i + 1, borrowedAt: new Date("2026-02-01")}] : [],
}));

for (const [name, docs] of Object.entries({authors, books, users})) {
    const collection = library.getCollection(name);
    if (collection.countDocuments() === 0) collection.insertMany(docs);
    else collection.bulkWrite(docs.map(doc => ({
        replaceOne: {filter: {_id: doc._id}, replacement: doc, upsert: true},
    })));
}
function counts() {
    return Object.fromEntries(["books", "authors", "users"].map(name => [
        name, library.getCollection(name).countDocuments(),
    ]));
}
section("Initial collection counts", counts());

const crudTag = new ObjectId();
const temporary = {lab06Demo: crudTag, authorId: 1, category: "Тест", genres: ["тест"], pages: 88, available: true};
try {
    const added = library.books.insertOne({...temporary, title: "Тестова книга", isbn: crudTag + "-1"});
    const batch = library.books.insertMany([
        {...temporary, title: "Тестова збірка", isbn: crudTag + "-2"},
        {...temporary, title: "Тестова повість", isbn: crudTag + "-3"},
    ]);
    const matched = library.books.find({
        lab06Demo: crudTag, pages: {$gte: 80},
        $or: [{category: "Тест"}, {available: false}],
    }).toArray();
    const updated = library.books.updateOne({_id: added.insertedId}, {
        $set: {pages: 96, "edition.format": "paper"}, $addToSet: {genres: "демонстрація"},
    });
    const removed = library.books.deleteOne({lab06Demo: crudTag, pages: {$gte: 96}});
    const removedBatch = library.books.deleteMany({lab06Demo: crudTag});
    const result = {
        insertedOne: added.acknowledged, insertedMany: Object.keys(batch.insertedIds).length,
        found: matched.length, modified: updated.modifiedCount,
        deletedOne: removed.deletedCount, deletedMany: removedBatch.deletedCount,
    };
    verify(result.insertedOne && result.insertedMany === 2 && result.found === 3 &&
        result.modified === 1 && result.deletedOne === 1 && result.deletedMany === 2, "CRUD failed");
    section("CRUD results", result);
} finally {
    library.books.deleteMany({lab06Demo: crudTag});
}

library.books.createIndex({publicationYear: 1}, {name: "year_asc"});
library.books.createIndex({genres: 1}, {name: "genres_multikey"});
library.books.createIndex({isbn: 1}, {name: "isbn_unique", unique: true});
library.books.createIndex({category: 1, available: 1, publicationYear: -1}, {name: "category_available_year"});
library.books.createIndex({title: "text", description: "text"}, {name: "title_description_text", default_language: "none"});
section("Book indexes", library.books.getIndexes().map(index => ({name: index.name, key: index.key, unique: index.name === "_id_" || index.unique === true})));

const complexBooks = library.books.find({
    $and: [
        {available: true},
        {genres: {$in: ["класика", "пригоди", "історія"]}},
        {$or: [{title: {$regex: "^К"}}, {publicationYear: {$gte: 1940}}]},
    ],
}, {_id: 0, title: 1, publicationYear: 1}).sort({title: 1}).toArray();
verify(complexBooks.length === 4, "Unexpected complex-query result");
section("Complex query", complexBooks);

const grouped = library.books.aggregate([
    {$group: {_id: "$category", books: {$sum: 1}, averagePages: {$avg: "$pages"}}},
    {$sort: {books: -1, _id: 1}},
    {$project: {_id: 0, category: "$_id", books: 1, averagePages: {$round: ["$averagePages", 2]}}},
]).toArray();
verify(grouped.length === 4 && grouped[0].books === 5, "Unexpected category summary");
section("Books by category and average page count", grouped);

const authorsWithBooks = [
    {$lookup: {from: "authors", localField: "authorId", foreignField: "_id", as: "author"}},
    {$unwind: "$author"},
    {$project: {_id: 0, title: 1, authorName: "$author.name", category: 1, publicationYear: 1}},
];
const joined = library.books.aggregate([...authorsWithBooks, {$sort: {title: 1}}]).toArray();
verify(joined.length === 10, "Unexpected lookup result");
section("Books joined to authors", joined);

const textMatches = library.books.find(
    {$text: {$search: "Карпати"}},
    {_id: 0, title: 1, score: {$meta: "textScore"}},
).sort({score: {$meta: "textScore"}, title: 1}).toArray();
verify(textMatches.length === 2, "Unexpected text-search result");
section("Text search for Карпати", textMatches);

const viewPipeline = [{$match: {available: true}}, ...authorsWithBooks];
const viewName = "available_book_catalog";
const existingView = library.getCollectionInfos({name: viewName})[0];
if (existingView) {
    verify(existingView.type === "view", "A collection already uses the view name");
    library.runCommand({collMod: viewName, viewOn: "books", pipeline: viewPipeline});
} else {
    library.createView(viewName, "books", viewPipeline);
}
const viewRows = library.getCollection(viewName).find().sort({title: 1}).toArray();
verify(viewRows.length === 9, "Unexpected view result");
section("Available catalog view", {count: viewRows.length, sample: viewRows.slice(0, 3)});
const finalCounts = counts();
verify(Object.values(finalCounts).every(count => count === 10), "Expected ten documents per collection");
section("Final collection counts", finalCounts);


