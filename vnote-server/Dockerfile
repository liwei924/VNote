FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /workspace/vnote-server
COPY pom.xml .
COPY src/main ./src/main
COPY --from=desktop /index.html /vnote.svg /*.js /*.css /workspace/vnote/
RUN mvn -B -ntp -DskipTests package

FROM eclipse-temurin:17-jre-jammy
WORKDIR /app
COPY --from=build /workspace/vnote-server/target/vnote-server-*.jar /app/vnote.jar
USER 10001:10001
ENTRYPOINT ["java","-XX:MaxRAMPercentage=65.0","-jar","/app/vnote.jar"]
