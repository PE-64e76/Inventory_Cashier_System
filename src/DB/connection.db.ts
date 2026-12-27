import { connect, connection } from "mongoose";
import { DB_URI, NODE_ENV } from "../config/config.service";
// Ensure every model is registered (import side-effects) before we sync indexes below.
import "./model";

export const connectDB = async () => {
    await connect(DB_URI as string, {
        serverSelectionTimeoutMS: 30000
    });

    const { setName, msg } = await connection.db!.admin().command({ hello: 1 });
    if (!setName && msg !== "isdbgrid") {
        throw new Error("MongoDB must run as a replica set because sales use transactions, see \"MongoDB setup\" in README.md");
    }

    // Keep MongoDB's actual indexes in sync with what the current Mongoose schemas
    // define: creates any indexes the schemas add and drops any left over from an
    // older version of a schema (e.g. a field that used to be `unique: true` and was
    // since removed/changed to a virtual). Restricted to non-production so an index
    // rebuild is never triggered unreviewed against a live production database.
    if (NODE_ENV !== "production") {
        await Promise.all(
            Object.values(connection.models).map((model) => model.syncIndexes())
        );
    }

    console.log(`DB connected successfully 📊`);
};
