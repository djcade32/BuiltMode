import type { Config } from "jest";

const config: Config = {
  preset: "ts-jest/presets/default-esm",
  testEnvironment: "node",
  extensionsToTreatAsEsm: [".ts"],

  // If you use path aliases later, you’ll map them here.
  moduleNameMapper: {
    // ts-jest ESM requires stripping ".js" that TS adds in NodeNext imports
    "^(\\.{1,2}/.*)\\.js$": "$1",
    "^@builtmode/shared/(.*)$": "<rootDir>/../packages/shared/src/$1.ts",
    "^@builtmode/shared$": "<rootDir>/../packages/shared/src/index.ts",
  },

  // jose only ships ES modules, which Jest cannot load here, so convert it to CommonJS.
  transform: {
    "^.+\\.tsx?$": ["ts-jest", { useESM: true }],
    "/node_modules/jose/.+\\.js$": [
      "babel-jest",
      { configFile: false, babelrc: false, plugins: ["@babel/plugin-transform-modules-commonjs"] },
    ],
  },
  transformIgnorePatterns: ["/node_modules/(?!jose/)"],

  testMatch: ["**/*.test.ts"],
  clearMocks: true,
};

export default config;