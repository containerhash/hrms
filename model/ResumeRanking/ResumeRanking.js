const mongoose = require("mongoose");

const RiskFactorSchema = new mongoose.Schema({
  score: {
    type: String,
    required: true,
  },
  worstCaseScenario: {
    type: String,
    required: true,
  },
});

const RewardFactorSchema = new mongoose.Schema({
  score: {
    type: String,
    required: true,
  },
  bestCaseScenario: {
    type: String,
    required: true,
  },
});

const SkillSchema = new mongoose.Schema({
  matchedSkills: {
    technical: [
      {
        type: String,
        required: true,
      },
    ],
    matchScore: {
      type: Number,
      required: true,
    },
  },
  unmatchedSkills: {
    technical: [
      {
        type: String,
        required: true,
      },
    ],
  },
  bonusSkills: {
    technical: [
      {
        type: String,
        required: true,
      },
    ],
  },
});

const ExperienceSchema = new mongoose.Schema({
  relevantExperience: {
    relevantYears: {
      type: String,
      required: true,
    },
    matchLevel: {
      type: String,
      required: true,
    },
    details: {
      type: String,
      required: true,
    },
  },
  irrelevantExperience: {
    irrelevantYears: {
      type: String,
      required: true,
    },
    details: {
      type: String,
      required: true,
    },
  },
});

const RankingSchema = new mongoose.Schema({
  applicantID: {
    type: String,
    required: true,
  },
  jobID: {
    type: String,
    required: true,
  },
  candidateStrengths: [
    {
      type: String,
      required: true,
    },
  ],
  candidateWeaknesses: [
    {
      type: String,
      required: true,
    },
  ],
  riskFactor: RiskFactorSchema,
  rewardFactor: RewardFactorSchema,
  overallFitRating: {
    type: Number,
    required: true,
  },
  scoreBreakdown: {
    experience: Number,
    skill: Number,
    llm: Number,
    risk: Number,
    reward: Number,
  },
  justification: {
    type: String,
    required: true,
  },
  skills: {
    type: SkillSchema,
    required: true,
  },
  experienceAnalysis: {
    type: ExperienceSchema,
    required: true,
  },
  recommendation: {
    type: String,
    required: true,
  },
  summary: {
    type: String,
    required: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

RankingSchema.index(
  { jobID: 1, applicantID: 1 },
  { unique: true, name: "ranking_per_job" }
);

const ResumeRankingModel = mongoose.model("ranking", RankingSchema);
module.exports = ResumeRankingModel;
