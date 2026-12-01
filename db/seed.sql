-- Demo data. Every account's password is: demo1234
-- Hash made with: node -e "require('bcryptjs').hash('demo1234',10).then(console.log)"

INSERT INTO SOS_BEG (ID, NAME, AIMAG_NAME) VALUES (1, 'Баянзүрх дүүргийн Боловсролын хэлтэс', 'Улаанбаатар');
INSERT INTO SOS_BEG (ID, NAME, AIMAG_NAME) VALUES (2, 'Дархан-Уул аймгийн Боловсролын газар', 'Дархан-Уул');

INSERT INTO SOS_SCHOOL (ID, NAME, BEG_ID) VALUES (1, 'Демо 1-р сургууль', 1);
INSERT INTO SOS_SCHOOL (ID, NAME, BEG_ID) VALUES (2, 'Демо 2-р сургууль', 2);

INSERT INTO SOS_USER (LOGIN, PASSWORD_HASH, ROLE, FULL_NAME, SCHOOL_ID, BEG_ID)
VALUES ('student1', '$2b$10$4qS3uftxl.YZ5.d2YaWwdOxbYKuEbXNOBMwo/iAfESvjZngzY.tiG', 'student', 'Демо Сурагч', 1, NULL);
INSERT INTO SOS_USER (LOGIN, PASSWORD_HASH, ROLE, FULL_NAME, SCHOOL_ID, BEG_ID)
VALUES ('school1', '$2b$10$4qS3uftxl.YZ5.d2YaWwdOxbYKuEbXNOBMwo/iAfESvjZngzY.tiG', 'school', 'Демо Сургуулийн менежер', 1, NULL);
INSERT INTO SOS_USER (LOGIN, PASSWORD_HASH, ROLE, FULL_NAME, SCHOOL_ID, BEG_ID)
VALUES ('beg1', '$2b$10$4qS3uftxl.YZ5.d2YaWwdOxbYKuEbXNOBMwo/iAfESvjZngzY.tiG', 'beg', 'Демо БЕГ мэргэжилтэн', NULL, 1);
INSERT INTO SOS_USER (LOGIN, PASSWORD_HASH, ROLE, FULL_NAME, SCHOOL_ID, BEG_ID)
VALUES ('ministry1', '$2b$10$4qS3uftxl.YZ5.d2YaWwdOxbYKuEbXNOBMwo/iAfESvjZngzY.tiG', 'ministry', 'Демо Яамны мэргэжилтэн', NULL, NULL);

COMMIT;
