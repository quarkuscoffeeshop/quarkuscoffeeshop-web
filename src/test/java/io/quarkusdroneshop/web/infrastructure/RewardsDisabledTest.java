package io.quarkusdroneshop.web.infrastructure;

import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.QuarkusTestProfile;
import io.quarkus.test.junit.TestProfile;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;

/** リワードサービス追加までは (既定値)、画面・API ともにリワードを出さない。 */
@QuarkusTest
@TestProfile(RewardsDisabledTest.Disabled.class)
class RewardsDisabledTest {

    public static class Disabled implements QuarkusTestProfile {
        @Override
        public Map<String, String> getConfigOverrides() {
            return Map.of("droneshop.rewards.enabled", "false");
        }
    }

    @Test
    void rewardsPageAndApiAreNotFound() {
        given().get("/rewards").then().statusCode(404);
        given().queryParam("name", "a@example.com").get("/rewards/summary").then().statusCode(404);
    }

    @Test
    void indexHidesRewardUi() {
        given().get("/").then().statusCode(200)
            .body(not(containsString("href=\"/rewards\"")))
            .body(not(containsString("rewardPointsItem")))
            .body(not(containsString("rewardsModal")))
            .body(containsString("data-rewards-enabled=\"false\""));
    }
}
