import { Entity, PrimaryKey, Property } from "@mikro-orm/core";

@Entity()
export class User {
  @PrimaryKey()
  id!: number;

  @Property({ type: "string", unique: true })
  username!: string;

  @Property({ type: "string", unique: true })
  email!: string;

  @Property({ type: "string" })
  password!: string;

  @Property({ nullable: true })
  firstName?: string;

  @Property({ nullable: true })
  lastName?: string;

  @Property({ nullable: true })
  dob?: Date;

  // Timestamps
  @Property({ onCreate: () => new Date() })
  createdAt?: Date;  // ✅ make optional for TS

  @Property({ onUpdate: () => new Date(), nullable: true })
  updatedAt?: Date;
}