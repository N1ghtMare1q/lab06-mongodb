const bench = db.getSiblingDB("library_benchmark").books;

for (let start = 0; start < 50000; start += 1000) {
    const records = Array.from({length: 1000}, (_, offset) => {
        const id = start + offset;
        return {updateOne: {
            filter: {_id: id},
            update: {$setOnInsert: {
                title: "Synthetic book " + id,
                category: "Category " + (id % 25),
                available: id % 3 !== 0,
                publicationYear: 1900 + Math.floor(id / 25),
            }},
            upsert: true,
        }};
    });
    bench.bulkWrite(records, {ordered: false});
}

bench.createIndex({publicationYear: 1}, {name: "year_asc"});
bench.createIndex({category: 1, available: 1, publicationYear: -1}, {name: "category_available_year"});

function summaries(explained) {
    const stages = [];
    function visit(node) {
        if (!node || typeof node !== "object") return;
        if (node.stage) stages.push(node.stage + (node.indexName ? " " + node.indexName : ""));
        for (const value of Object.values(node)) visit(value);
    }
    visit(explained.queryPlanner.winningPlan);
    const stats = explained.executionStats;
    return {
        stages, matched: stats.nReturned, documents: stats.totalDocsExamined,
        keys: stats.totalKeysExamined, milliseconds: stats.executionTimeMillis,
    };
}

function compare(label, makeCursor, indexName) {
    const without = {$natural: 1};
    const modes = [["without index", without], ["with index", indexName]];
    const readings = {};
    for (const [mode, hint] of modes) {
        makeCursor().hint(hint).explain("executionStats");
        readings[mode] = Array.from({length: 5}, () =>
            summaries(makeCursor().hint(hint).explain("executionStats")));
    }
    const baseline = readings["without index"][0];
    const optimized = readings["with index"][0];
    if (baseline.matched !== optimized.matched || !baseline.stages.includes("COLLSCAN") ||
        !optimized.stages.some(stage => stage.startsWith("IXSCAN")) ||
        optimized.documents >= baseline.documents) {
        throw new Error("Unexpected execution plans: " + label);
    }
    print("\n=== " + label + " ===");
    for (const [mode, samples] of Object.entries(readings)) {
        const times = samples.map(sample => sample.milliseconds).sort((a, b) => a - b);
        const {milliseconds, ...plan} = samples[0];
        printjson({mode, ...plan, medianMilliseconds: times[2], allMilliseconds: times});
    }
}

print("Benchmark document count: " + bench.countDocuments());
compare("Year equality", () => bench.find({publicationYear: 2000}), "year_asc");
compare("Available books by category and newest first", () => bench.find({
    category: "Category 3", available: true, publicationYear: {$gte: 3000},
}).sort({publicationYear: -1}).limit(20), "category_available_year");

