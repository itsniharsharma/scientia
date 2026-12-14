export interface BatchStudentDto {
  studentId: string;
  username: string;
  fullName: string;
  phone: string;
  email: string | null;
  joinedAt: string;
}

export interface BatchDto {
  id: string;
  name: string;
  teacherId: string;
  organisationId: string | null;
  studentCount: number;
  testCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface BatchDetailDto extends BatchDto {
  students: BatchStudentDto[];
}
