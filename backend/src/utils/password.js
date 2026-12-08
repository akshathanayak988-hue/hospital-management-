import bcrypt from "bcryptjs";
import { config } from "../config.js";

export const hashPassword = (plain) => bcrypt.hash(plain, config.bcryptRounds);
