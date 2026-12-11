import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IArtisanSkill extends Document {
  organizationId: Types.ObjectId;
  artisanId: Types.ObjectId;
  skillName: string;
  category: string;
  proficiency: 'beginner' | 'intermediate' | 'expert';
  proficiencyScore: number;
  yearsOfExperience: number;
  createdAt: Date;
  updatedAt: Date;
}

const artisanSkillSchema = new Schema<IArtisanSkill>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    artisanId: {
      type: Schema.Types.ObjectId,
      ref: 'Artisan',
      required: true,
      index: true,
    },
    skillName: { type: String, required: true, trim: true },
    category: { type: String, default: 'General', trim: true },
    proficiency: {
      type: String,
      enum: ['beginner', 'intermediate', 'expert'],
      default: 'intermediate',
    },
    proficiencyScore: { type: Number, default: 75, min: 0, max: 100 },
    yearsOfExperience: { type: Number, default: 1, min: 0 },
  },
  { timestamps: true }
);

artisanSkillSchema.index({ organizationId: 1, artisanId: 1, skillName: 1 }, { unique: true });

export const ArtisanSkill = mongoose.model<IArtisanSkill>('ArtisanSkill', artisanSkillSchema);
