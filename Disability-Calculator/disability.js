/* ============================================================
  THEWING.AI • VA DISABILITY RATING CALCULATOR
  disability.js
  v1.1.0

  PURPOSE
  -------------------------------------------------------------
  - Calculate VA combined ratings under 38 CFR § 4.25
  - Render the new segmented whole-person graph
  - Estimate standard monthly VA disability compensation
  - Expose live calculator state for Ask Amy

  IMPORTANT
  -------------------------------------------------------------
  - No 38 CFR § 4.26 bilateral-factor calculation
  - No SMC, spouse A&A, DIC, retirement pay, or offset logic
  - 0% conditions do not increase the combined value
  - Intermediate values are carried forward as whole numbers
  - Final nearest-10 rounding happens only after all ratings combine
============================================================ */

(function () {
  "use strict";

  const ROOT = document.getElementById("thewing-disability-calculator");

  if (
    !ROOT ||
    ROOT.dataset.runtimeBound === "true"
  ) {
    return;
  }

  ROOT.dataset.runtimeBound = "true";

  const $ = (selector) =>
    ROOT.querySelector(selector);

  const $$ = (selector) =>
    Array.from(
      ROOT.querySelectorAll(selector)
    );


  /* ============================================================
    1. CONFIGURATION
  ============================================================ */

  const DISABILITY_RUNTIME_VERSION =
    "disability-2027.1";

  const COMBINED_RATING_RULE_VERSION =
    "38-cfr-4.25";

  const VA_RATE_VERSION =
    "official-va-2027.1";

  const MAX_DISABILITIES =
    20;

  const GRAPH_COLOR_COUNT =
    8;

  const VALID_RATINGS =
    Object.freeze([
      0,
      10,
      20,
      30,
      40,
      50,
      60,
      70,
      80,
      90,
      100
    ]);

  const SUPPORTED_COMPENSATION_RATINGS =
    Object.freeze([
      10,
      20,
      30,
      40,
      50,
      60,
      70,
      80,
      90,
      100
    ]);


  /* ============================================================
    2. DOM REFERENCES
  ============================================================ */

  const els = {

    /* OVERVIEW */

    scoreRing:
      $("#dcScoreRing"),

    officialRating:
      $("#dcOfficialRating"),

    combinedValue:
      $("#dcCombinedValue"),

    monthlyCompensation:
      $("#dcMonthlyCompensation"),

    highestRating:
      $("#dcHighestRating"),

    combinedValueSummary:
      $("#dcCombinedValueSummary"),

    officialRatingSummary:
      $("#dcOfficialRatingSummary"),


    /* DISABILITY INPUTS */

    disabilityList:
      $("#dcDisabilityList"),

    addDisabilityButton:
      $("#dcAddDisabilityButton"),


    /* NEW GRAPH */

    ratingBuildGraph:
      $("#dcRatingBuildGraph"),

    graphCombinedValue:
      $("#dcGraphCombinedValue"),

    contributionTrack:
      $("#dcContributionTrack"),

    graphWholePersonLabel:
      $("#dcGraphWholePersonLabel"),

    graphRemaining:
      $("#dcGraphRemaining"),

    graphDisabilityRows:
      $("#dcGraphDisabilityRows"),

    buildCombinedFinal:
      $("#dcBuildCombinedFinal"),

    buildOfficialFinal:
      $("#dcBuildOfficialFinal"),


    /* DEPENDENTS */

    dependentProfile:
      $("#dcDependentProfile"),

    customDependents:
      $("#dcCustomDependents"),

    hasSpouse:
      $("#dcHasSpouse"),

    childrenUnder18:
      $("#dcChildrenUnder18"),

    childrenSchool:
      $("#dcChildrenSchool"),

    dependentParents:
      $("#dcDependentParents"),


    /* COMPENSATION */

    compensationAmount:
      $("#dcCompensationAmount"),

    compensationNote:
      $(".dc-compensation-note"),


    /* HUD / ACCESSIBILITY */

    amyHudSlot:
      $("#dcAmyHudSlot"),

    liveRegion:
      $("#dcLiveRegion")
  };


  /* ============================================================
    3. CURRENT VA COMPENSATION TABLES

    Browser mirror of official-va.js
    Rate version: official-va-2027.1
    Effective Dec. 1, 2026
  ============================================================ */

  const SOLO_10_20 =
    Object.freeze({

      10:
        186.92,

      20:
        369.50

    });


  const BASE_30_60_NO_CHILDREN =
    Object.freeze({

      alone: {
        30: 572.36,
        40: 824.49,
        50: 1173.68,
        60: 1486.68
      },

      spouse: {
        30: 640.36,
        40: 915.49,
        50: 1286.68,
        60: 1622.68
      },

      spouse_1_parent: {
        30: 694.36,
        40: 988.49,
        50: 1377.68,
        60: 1731.68
      },

      spouse_2_parents: {
        30: 748.36,
        40: 1061.49,
        50: 1468.68,
        60: 1840.68
      },

      one_parent: {
        30: 626.36,
        40: 897.49,
        50: 1264.68,
        60: 1595.68
      },

      two_parents: {
        30: 680.36,
        40: 970.49,
        50: 1355.68,
        60: 1704.68
      }

    });


  const BASE_30_60_WITH_CHILDREN =
    Object.freeze({

      child_only: {
        30: 617.36,
        40: 884.49,
        50: 1249.68,
        60: 1577.68
      },

      spouse_child: {
        30: 690.36,
        40: 981.49,
        50: 1370.68,
        60: 1722.68
      },

      spouse_child_1_parent: {
        30: 744.36,
        40: 1054.49,
        50: 1461.68,
        60: 1831.68
      },

      spouse_child_2_parents: {
        30: 798.36,
        40: 1127.49,
        50: 1552.68,
        60: 1940.68
      },

      child_1_parent: {
        30: 671.36,
        40: 957.49,
        50: 1340.68,
        60: 1686.68
      },

      child_2_parents: {
        30: 725.36,
        40: 1030.49,
        50: 1431.68,
        60: 1795.68
      }

    });


  const ADDED_30_60 =
    Object.freeze({

      childUnder18: {
        30: 33.00,
        40: 45.00,
        50: 56.00,
        60: 67.00
      },

      childOver18School: {
        30: 109.00,
        40: 146.00,
        50: 182.00,
        60: 219.00
      }

    });


  const BASE_70_100_NO_CHILDREN =
    Object.freeze({

      alone: {
        70: 1873.55,
        80: 2177.83,
        90: 2447.34,
        100: 4080.37
      },

      spouse: {
        70: 2032.55,
        80: 2359.83,
        90: 2651.34,
        100: 4307.87
      },

      spouse_1_parent: {
        70: 2159.55,
        80: 2505.83,
        90: 2815.34,
        100: 4490.45
      },

      spouse_2_parents: {
        70: 2286.55,
        80: 2651.83,
        90: 2979.34,
        100: 4673.03
      },

      one_parent: {
        70: 2000.55,
        80: 2383.83,
        90: 2611.34,
        100: 4262.95
      },

      two_parents: {
        70: 2127.55,
        80: 2469.83,
        90: 2775.34,
        100: 4445.53
      }

    });


  const BASE_70_100_WITH_CHILDREN =
    Object.freeze({

      child_only: {
        70: 1979.55,
        80: 2298.83,
        90: 2583.34,
        100: 4232.51
      },

      spouse_child: {
        70: 2148.55,
        80: 2492.83,
        90: 2801.34,
        100: 4474.47
      },

      spouse_child_1_parent: {
        70: 2275.55,
        80: 2638.83,
        90: 2965.34,
        100: 4657.05
      },

      spouse_child_2_parents: {
        70: 2402.55,
        80: 2784.83,
        90: 3129.34,
        100: 4839.63
      },

      child_1_parent: {
        70: 2106.55,
        80: 2444.83,
        90: 2747.34,
        100: 4415.09
      },

      child_2_parents: {
        70: 2233.55,
        80: 2590.83,
        90: 2911.34,
        100: 4597.67
      }

    });


  const ADDED_70_100 =
    Object.freeze({

      childUnder18: {
        70: 79.00,
        80: 90.00,
        90: 101.00,
        100: 113.04
      },

      childOver18School: {
        70: 255.00,
        80: 292.00,
        90: 328.00,
        100: 365.14
      }

    });


  /* ============================================================
    4. HELPERS
  ============================================================ */

  function clamp(
    value,
    min,
    max
  ) {

    return Math.max(
      min,
      Math.min(
        max,
        value
      )
    );
  }


  function round2(
    value
  ) {

    return Number(
      (
        Number(value) ||
        0
      ).toFixed(2)
    );
  }


  function money2(
    value
  ) {

    return "$" +
      (
        Number(value) ||
        0
      ).toLocaleString(
        undefined,
        {
          minimumFractionDigits:
            2,

          maximumFractionDigits:
            2
        }
      );
  }


  function setText(
    element,
    value
  ) {

    if (!element) {
      return;
    }

    element.textContent =
      String(
        value == null
          ? ""
          : value
      );
  }


  function toNonNegativeInt(
    value,
    fallback = 0
  ) {

    const number =
      Number(value);

    return (
      Number.isFinite(number) &&
      number >= 0
    )
      ? Math.floor(number)
      : Number(
          fallback ||
          0
        );
  }


  function isValidRating(
    value
  ) {

    return VALID_RATINGS.includes(
      Number(value)
    );
  }


  /* ============================================================
    5. FINAL VA ROUNDING
  ============================================================ */

  function roundFinalVARating(
    combinedValue
  ) {

    const value =
      clamp(
        Math.round(
          Number(combinedValue) ||
          0
        ),
        0,
        100
      );

    if (
      value === 0
    ) {

      return 0;
    }

    return clamp(
      Math.floor(
        (
          value +
          5
        ) /
        10
      ) *
      10,
      0,
      100
    );
  }


  /* ============================================================
    6. COMBINE TWO RATINGS
  ============================================================ */

  function combineTwoRatings(
    currentCombined,
    nextRating
  ) {

    const current =
      clamp(
        Number(currentCombined) ||
        0,
        0,
        100
      );

    const rating =
      clamp(
        Number(nextRating) ||
        0,
        0,
        100
      );

    const remainingBefore =
      100 -
      current;

    const rawContribution =
      remainingBefore *
      (
        rating /
        100
      );

    const rawCombined =
      current +
      rawContribution;

    const combined =
      clamp(
        Math.round(
          rawCombined
        ),
        0,
        100
      );

    return {

      current,

      rating,

      remainingBefore,

      rawContribution,

      rawCombined,

      combined,

      contribution:
        combined -
        current,

      remainingAfter:
        100 -
        combined

    };
  }


  /* ============================================================
    7. COMPLETE 38 CFR § 4.25 CALCULATION

    sourceIndex preserves the current input-card identity so the
    graph can keep each Disability # tied to one color even after
    ratings are sorted highest-to-lowest for the VA calculation.
  ============================================================ */

  function calculateCombinedRating(
    inputRatings
  ) {

    if (!Array.isArray(inputRatings) || inputRatings.length > MAX_DISABILITIES ||
      inputRatings.some(value => typeof value !== "number" || !VALID_RATINGS.includes(value))) {
      throw new RangeError("Ratings must be numeric percentages in increments of 10, with at most 20 entries.");
    }

    const ratingEntries =
      (
        Array.isArray(
          inputRatings
        )
          ? inputRatings
          : []
      )

        .map(
          (
            value,
            index
          ) => ({
            rating:
              Number(value),

            sourceIndex:
              index + 1
          })
        )

        .filter(
          entry =>
            isValidRating(
              entry.rating
            ) &&
            entry.rating > 0
        )

        .sort(
          (
            a,
            b
          ) =>
            (
              b.rating -
              a.rating
            ) ||
            (
              a.sourceIndex -
              b.sourceIndex
            )
        );


    const ratings =
      ratingEntries.map(
        entry =>
          entry.rating
      );


    if (
      !ratingEntries.length
    ) {

      return {

        ratings:
          [],

        ratingEntries:
          [],

        highestRating:
          0,

        combinedValue:
          0,

        officialRating:
          0,

        remainingEfficiency:
          100,

        steps:
          []

      };
    }


    const steps =
      [];

    let combined =
      0;


    ratingEntries.forEach(
      (
        entry,
        index
      ) => {

        const rating =
          entry.rating;


        if (
          index === 0
        ) {

          combined =
            rating;

          steps.push({

            index:
              1,

            sourceIndex:
              entry.sourceIndex,

            rating,

            previousCombined:
              0,

            remainingBefore:
              100,

            rawContribution:
              rating,

            contribution:
              rating,

            rawCombined:
              rating,

            combined,

            remainingAfter:
              100 -
              combined

          });

          return;
        }


        const result =
          combineTwoRatings(
            combined,
            rating
          );


        combined =
          result.combined;


        steps.push({

          index:
            index + 1,

          sourceIndex:
            entry.sourceIndex,

          rating,

          previousCombined:
            result.current,

          remainingBefore:
            result.remainingBefore,

          rawContribution:
            result.rawContribution,

          contribution:
            result.contribution,

          rawCombined:
            result.rawCombined,

          combined:
            result.combined,

          remainingAfter:
            result.remainingAfter

        });

      }
    );


    return {

      ratings,

      ratingEntries:
        ratingEntries.map(
          entry => ({
            ...entry
          })
        ),

      highestRating:
        ratings[0] ||
        0,

      combinedValue:
        combined,

      officialRating:
        roundFinalVARating(
          combined
        ),

      remainingEfficiency:
        100 -
        combined,

      steps

    };
  }


  /* ============================================================
    8. READ RATINGS
  ============================================================ */

  function getRatingSelects() {

    return $$(
      "[data-disability-rating]"
    );
  }


  function inputFailure(element, message, status = "invalid") {
    const error = new Error(message);
    error.element = element;
    error.inputStatus = status;
    throw error;
  }

  function readCount(element, label, max) {
    const raw = element?.value;
    const value = Number(raw);
    if (typeof raw !== "string" || !raw.trim() || element.validity?.badInput
      || !Number.isFinite(value) || !Number.isInteger(value) || value < 0 || value > max) {
      inputFailure(element, `${label}: enter a whole number from 0 to ${max}.`);
    }
    return value;
  }

  function readRatings() {
    const selects = getRatingSelects();
    if (!selects.length) inputFailure(null, "Enter at least one rating. An empty list is not a 0% rating.", "empty");
    if (selects.length > MAX_DISABILITIES) inputFailure(null, `Enter at most ${MAX_DISABILITIES} ratings.`);
    return selects.map(select => {
      const value = Number(select.value);
      if (!select.value.trim() || !VALID_RATINGS.includes(value)) {
        inputFailure(select, "Select a rating from 0% to 100% in increments of 10.");
      }
      return value;
    });
  }

  /* ============================================================
    9. DEPENDENT PROFILE
  ============================================================ */

  function getDependentProfileLabel(
    value
  ) {

    const labels = {

      "veteran-only":
        "Veteran Only",

      "veteran-spouse":
        "Veteran + Spouse",

      "veteran-child":
        "Veteran + Child",

      "veteran-spouse-child":
        "Veteran + Spouse + Child",

      "custom":
        "Custom Dependents"

    };

    return (
      labels[value] ||
      "Veteran Only"
    );
  }


  function readDependents() {

    const profile =
      String(
        els.dependentProfile
          ? els.dependentProfile.value
          : "veteran-only"
      );


    if (!["veteran-only", "veteran-spouse", "veteran-child", "veteran-spouse-child", "custom"].includes(profile)) {
      inputFailure(els.dependentProfile, "Choose a supported dependent profile.");
    }

    const profileLabel =
      getDependentProfileLabel(
        profile
      );


    if (
      profile ===
      "veteran-spouse"
    ) {

      return {

        profile,

        profileLabel,

        spouse:
          true,

        childrenUnder18:
          0,

        childrenInSchoolOver18:
          0,

        dependentParents:
          0

      };
    }


    if (
      profile ===
      "veteran-child"
    ) {

      return {

        profile,

        profileLabel,

        spouse:
          false,

        childrenUnder18:
          1,

        childrenInSchoolOver18:
          0,

        dependentParents:
          0

      };
    }


    if (
      profile ===
      "veteran-spouse-child"
    ) {

      return {

        profile,

        profileLabel,

        spouse:
          true,

        childrenUnder18:
          1,

        childrenInSchoolOver18:
          0,

        dependentParents:
          0

      };
    }


    if (
      profile ===
      "custom"
    ) {

      if (!els.hasSpouse || typeof els.hasSpouse.checked !== "boolean" || els.hasSpouse.indeterminate) {
        inputFailure(els.hasSpouse, "Choose whether a spouse is included.");
      }
      return {
        profile, profileLabel, spouse: els.hasSpouse.checked,
        childrenUnder18: readCount(els.childrenUnder18, "Children under 18", 20),
        childrenInSchoolOver18: readCount(els.childrenSchool, "Children in school", 20),
        dependentParents: readCount(els.dependentParents, "Dependent parents", 2)
      };
    }


    return {

      profile:
        "veteran-only",

      profileLabel:
        "Veteran Only",

      spouse:
        false,

      childrenUnder18:
        0,

      childrenInSchoolOver18:
        0,

      dependentParents:
        0

    };
  }


  /* ============================================================
    10. COMPENSATION HELPERS
  ============================================================ */

  function getRateBand(
    rating
  ) {

    const value =
      Number(
        rating
      );

    if (
      value === 10 ||
      value === 20
    ) {

      return "10_20";
    }


    if (
      [
        30,
        40,
        50,
        60
      ].includes(
        value
      )
    ) {

      return "30_60";
    }


    if (
      [
        70,
        80,
        90,
        100
      ].includes(
        value
      )
    ) {

      return "70_100";
    }


    return null;
  }


  function pickBaseKey(
    spouse,
    parents,
    hasAnyChildren
  ) {

    if (
      !hasAnyChildren
    ) {

      if (
        spouse &&
        parents === 0
      ) {
        return "spouse";
      }

      if (
        spouse &&
        parents === 1
      ) {
        return "spouse_1_parent";
      }

      if (
        spouse &&
        parents === 2
      ) {
        return "spouse_2_parents";
      }

      if (
        !spouse &&
        parents === 0
      ) {
        return "alone";
      }

      if (
        !spouse &&
        parents === 1
      ) {
        return "one_parent";
      }

      if (
        !spouse &&
        parents === 2
      ) {
        return "two_parents";
      }
    }


    if (
      hasAnyChildren
    ) {

      if (
        spouse &&
        parents === 0
      ) {
        return "spouse_child";
      }

      if (
        spouse &&
        parents === 1
      ) {
        return "spouse_child_1_parent";
      }

      if (
        spouse &&
        parents === 2
      ) {
        return "spouse_child_2_parents";
      }

      if (
        !spouse &&
        parents === 0
      ) {
        return "child_only";
      }

      if (
        !spouse &&
        parents === 1
      ) {
        return "child_1_parent";
      }

      if (
        !spouse &&
        parents === 2
      ) {
        return "child_2_parents";
      }
    }


    return null;
  }


  function getBaseRateTable(
    rating,
    hasAnyChildren
  ) {

    const band =
      getRateBand(
        rating
      );


    if (
      band ===
      "30_60"
    ) {

      return hasAnyChildren
        ? BASE_30_60_WITH_CHILDREN
        : BASE_30_60_NO_CHILDREN;
    }


    if (
      band ===
      "70_100"
    ) {

      return hasAnyChildren
        ? BASE_70_100_WITH_CHILDREN
        : BASE_70_100_NO_CHILDREN;
    }


    return null;
  }


  function getAddedAmountsTable(
    rating
  ) {

    const band =
      getRateBand(
        rating
      );


    if (
      band ===
      "30_60"
    ) {

      return ADDED_30_60;
    }


    if (
      band ===
      "70_100"
    ) {

      return ADDED_70_100;
    }


    return null;
  }


  /* ============================================================
    11. VA COMPENSATION
  ============================================================ */

  function getVACompensation(
    input = {}
  ) {

    if (typeof input.spouse !== "boolean" ||
      [["childrenUnder18",20],["childrenInSchoolOver18",20],["dependentParents",2]]
        .some(([key,max]) => !Number.isInteger(input[key]) || input[key] < 0 || input[key] > max)) {
      return {ok:false, error:"Dependent selections must be explicit and counts must be whole numbers within supported limits.", monthlyVA:null, rateVersion:VA_RATE_VERSION};
    }

    if (typeof input.rating !== "number" || !VALID_RATINGS.includes(input.rating)) {
      return {ok:false, error:"Choose a supported numeric rating.", monthlyVA:null, rateVersion:VA_RATE_VERSION};
    }

    const rating =
      Number(
        input.rating
      );


    if (
      rating === 0
    ) {

      return {

        ok:
          true,

        rating:
          0,

        monthlyVA:
          0,

        baseMonthlyVA:
          0,

        addedChildrenUnder18:
          0,

        addedChildrenInSchoolOver18:
          0,

        dependentStatusKey:
          "none",

        rateVersion:
          VA_RATE_VERSION

      };
    }


    if (
      !SUPPORTED_COMPENSATION_RATINGS.includes(
        rating
      )
    ) {

      return {

        ok:
          false,

        error:
          "Unsupported VA compensation rating.",

        rating,

        monthlyVA:
          0,

        rateVersion:
          VA_RATE_VERSION

      };
    }


    const spouse =
      Boolean(
        input.spouse
      );


    const dependentParents =
      clamp(
        toNonNegativeInt(
          input.dependentParents
        ),
        0,
        2
      );


    const childrenUnder18 =
      toNonNegativeInt(
        input.childrenUnder18
      );


    const childrenInSchoolOver18 =
      toNonNegativeInt(
        input.childrenInSchoolOver18
      );


    if (
      rating === 10 ||
      rating === 20
    ) {

      return {

        ok:
          true,

        rating,

        spouse,

        dependentParents,

        childrenUnder18,

        childrenInSchoolOver18,

        monthlyVA:
          SOLO_10_20[
            rating
          ],

        baseMonthlyVA:
          SOLO_10_20[
            rating
          ],

        addedChildrenUnder18:
          0,

        addedChildrenInSchoolOver18:
          0,

        dependentStatusKey:
          "solo_10_20",

        rateVersion:
          VA_RATE_VERSION

      };
    }


    const hasAnyChildren =
      (
        childrenUnder18 +
        childrenInSchoolOver18
      ) >
      0;


    // The child-inclusive base covers an under-18 child in this UI.
    // Qualifying school children receive their separate allowance below;
    // they must not also trigger the child-inclusive base.
    // VA school-child rule: https://www.benefits.va.gov/COMPENSATION/resources_comp01.asp
    const hasBaseChild = childrenUnder18 > 0;

    const baseKey =
      pickBaseKey(
        spouse,
        dependentParents,
        hasBaseChild
      );


    const baseTable =
      getBaseRateTable(
        rating,
        hasBaseChild
      );


    if (
      !baseKey ||
      !baseTable ||
      !baseTable[
        baseKey
      ]
    ) {

      return {

        ok:
          false,

        error:
          "Unable to determine VA dependent status.",

        rating,

        monthlyVA:
          0,

        rateVersion:
          VA_RATE_VERSION

      };
    }


    const baseMonthlyVA =
      Number(
        baseTable[
          baseKey
        ][
          rating
        ]
      );


    if (
      !Number.isFinite(
        baseMonthlyVA
      )
    ) {

      return {

        ok:
          false,

        error:
          "VA compensation rate not found.",

        rating,

        monthlyVA:
          0,

        rateVersion:
          VA_RATE_VERSION

      };
    }


    let addedChildrenUnder18 =
      0;


    let addedChildrenInSchoolOver18 =
      0;


    const addedTable =
      getAddedAmountsTable(
        rating
      );


    if (
      hasAnyChildren &&
      addedTable
    ) {

      const extraUnder18Count =
        Math.max(
          0,
          childrenUnder18 -
          1
        );


      const schoolCount =
        childrenInSchoolOver18;


      addedChildrenUnder18 =
        extraUnder18Count *
        Number(
          addedTable
            .childUnder18[
              rating
            ] ||
          0
        );


      addedChildrenInSchoolOver18 =
        schoolCount *
        Number(
          addedTable
            .childOver18School[
              rating
            ] ||
          0
        );
    }


    return {

      ok:
        true,

      rating,

      spouse,

      dependentParents,

      childrenUnder18,

      childrenInSchoolOver18,

      monthlyVA:
        round2(
          baseMonthlyVA +
          addedChildrenUnder18 +
          addedChildrenInSchoolOver18
        ),

      baseMonthlyVA:
        round2(
          baseMonthlyVA
        ),

      addedChildrenUnder18:
        round2(
          addedChildrenUnder18
        ),

      addedChildrenInSchoolOver18:
        round2(
          addedChildrenInSchoolOver18
        ),

      dependentStatusKey:
        baseKey,

      rateVersion:
        VA_RATE_VERSION

    };
  }


  /* ============================================================
    12. DEPENDENT VISIBILITY
  ============================================================ */

  function updateCustomDependentVisibility() {

    if (
      !els.dependentProfile ||
      !els.customDependents
    ) {

      return;
    }


    els.customDependents.hidden =
      els.dependentProfile.value !==
      "custom";
  }


  /* ============================================================
    13. OVERVIEW RENDERING
  ============================================================ */

  function renderOverview(
    result,
    compensation
  ) {

    const combined =
      Number(
        result.combinedValue ||
        0
      );


    const official =
      Number(
        result.officialRating ||
        0
      );


    const highest =
      Number(
        result.highestRating ||
        0
      );


    const monthly =
      Number(
        compensation.monthlyVA ||
        0
      );


    if (
      els.scoreRing
    ) {

      els.scoreRing.style.setProperty(
        "--rating-percent",
        String(
          clamp(
            official,
            0,
            100
          )
        )
      );
    }


    setText(
      els.officialRating,
      official +
      "%"
    );


    setText(
      els.combinedValue,
      combined +
      "%"
    );


    setText(
      els.monthlyCompensation,
      money2(
        monthly
      )
    );


    setText(
      els.highestRating,
      highest +
      "%"
    );


    setText(
      els.combinedValueSummary,
      combined +
      "%"
    );


    setText(
      els.officialRatingSummary,
      official +
      "%"
    );
  }


  /* ============================================================
    14. GRAPH HELPERS
  ============================================================ */

  function getGraphColorClass(
    sourceIndex
  ) {

    const safeIndex =
      Math.max(
        1,
        Number(
          sourceIndex
        ) ||
        1
      );


    const colorIndex =
      (
        (
          safeIndex -
          1
        ) %
        GRAPH_COLOR_COUNT
      ) +
      1;


    return (
      "dc-graph-color-" +
      colorIndex
    );
  }


  function createGraphSpan(
    className
  ) {

    const span =
      document.createElement(
        "span"
      );


    span.className =
      className;


    span.setAttribute(
      "aria-hidden",
      "true"
    );


    return span;
  }


  /* ============================================================
    15. MAIN CUMULATIVE CONTRIBUTION BAR

    Main-bar widths use actual whole-person contribution:

      50 / 50 / 20

      #1 contributes 50 points
      #2 contributes 25 points
      #3 contributes  5 points

      20 points remain

    The individual rows below still show 50%, 50%, and 20%.
  ============================================================ */

  function renderContributionTrack(
    result
  ) {

    if (
      !els.contributionTrack
    ) {

      return;
    }


    els.contributionTrack
      .replaceChildren();


    const steps =
      Array.isArray(
        result.steps
      )
        ? result.steps
        : [];


    steps.forEach(
      step => {

        const contribution =
          clamp(
            Number(
              step.contribution
            ) ||
            0,
            0,
            100
          );


        if (
          contribution <= 0
        ) {

          return;
        }


        const sourceIndex =
          step.sourceIndex ||
          step.index;


        const segment =
          createGraphSpan(
            "dc-contribution-segment " +
            getGraphColorClass(
              sourceIndex
            )
          );


        segment.style.width =
          contribution +
          "%";


        segment.dataset.contribution =
          String(
            contribution
          );


        segment.dataset.rating =
          String(
            step.rating
          );


        segment.dataset.disabilityIndex =
          String(
            sourceIndex
          );


        els.contributionTrack
          .appendChild(
            segment
          );
      }
    );


    const remaining =
      clamp(
        Number(
          result.remainingEfficiency
        ) ||
        0,
        0,
        100
      );


    const remainingSegment =
      createGraphSpan(
        "dc-contribution-remaining"
      );


    remainingSegment.style.width =
      remaining +
      "%";


    remainingSegment.dataset.contributionRemaining =
      "true";


    els.contributionTrack
      .appendChild(
        remainingSegment
      );


    els.contributionTrack.setAttribute(
      "aria-label",
      "Combined disability contribution bar showing " +
      result.combinedValue +
      "% combined disability and " +
      remaining +
      "% remaining efficiency."
    );
  }


  /* ============================================================
    16. INDIVIDUAL DISABILITY ROWS

    Individual row width = assigned rating.
    Main cumulative segment width = actual contribution.
  ============================================================ */

  function createDisabilityGraphRow(
    step
  ) {

    const sourceIndex =
      Number(
        step.sourceIndex ||
        step.index ||
        1
      );


    const rating =
      clamp(
        Number(
          step.rating
        ) ||
        0,
        0,
        100
      );


    const row =
      document.createElement(
        "div"
      );


    row.className =
      "dc-disability-graph-row";


    row.dataset.graphDisabilityRow =
      String(
        sourceIndex
      );


    row.dataset.calculationStep =
      String(
        step.index ||
        1
      );


    const value =
      document.createElement(
        "div"
      );


    value.className =
      "dc-disability-graph-value";


    value.textContent =
      rating +
      "%";


    const main =
      document.createElement(
        "div"
      );


    main.className =
      "dc-disability-graph-main";


    const track =
      document.createElement(
        "div"
      );


    track.className =
      "dc-disability-graph-track";


    const fill =
      createGraphSpan(
        "dc-disability-graph-fill " +
        getGraphColorClass(
          sourceIndex
        )
      );


    fill.style.width =
      rating +
      "%";


    track.appendChild(
      fill
    );


    const meta =
      document.createElement(
        "div"
      );


    meta.className =
      "dc-disability-graph-meta";


    const label =
      document.createElement(
        "span"
      );


    label.className =
      "dc-disability-graph-label";


    label.textContent =
      "Disability #" +
      sourceIndex;


    meta.appendChild(
      label
    );


    main.append(
      track,
      meta
    );


    row.append(
      value,
      main
    );


    return row;
  }


  function createEmptyDisabilityGraphRow() {

    const row =
      document.createElement(
        "div"
      );


    row.className =
      "dc-disability-graph-row dc-disability-graph-row-empty";


    const value =
      document.createElement(
        "div"
      );


    value.className =
      "dc-disability-graph-value";


    value.textContent =
      "0%";


    const main =
      document.createElement(
        "div"
      );


    main.className =
      "dc-disability-graph-main";


    const track =
      document.createElement(
        "div"
      );


    track.className =
      "dc-disability-graph-track";


    const fill =
      createGraphSpan(
        "dc-disability-graph-fill dc-graph-color-1"
      );


    fill.style.width =
      "0%";


    track.appendChild(
      fill
    );


    const meta =
      document.createElement(
        "div"
      );


    meta.className =
      "dc-disability-graph-meta";


    const label =
      document.createElement(
        "span"
      );


    label.className =
      "dc-disability-graph-label";


    label.textContent =
      "No compensable disability rating entered";


    meta.appendChild(
      label
    );


    main.append(
      track,
      meta
    );


    row.append(
      value,
      main
    );


    return row;
  }


  function renderDisabilityRows(
    result
  ) {

    if (
      !els.graphDisabilityRows
    ) {

      return;
    }


    els.graphDisabilityRows
      .replaceChildren();


    const steps =
      Array.isArray(
        result.steps
      )
        ? result.steps
        : [];


    if (
      !steps.length
    ) {

      els.graphDisabilityRows
        .appendChild(
          createEmptyDisabilityGraphRow()
        );

      return;
    }


    steps.forEach(
      step => {

        els.graphDisabilityRows
          .appendChild(
            createDisabilityGraphRow(
              step
            )
          );
      }
    );
  }


  /* ============================================================
    17. GRAPH RENDERER
  ============================================================ */

  function renderBuildGraph(
    result
  ) {

    const combinedValue =
      clamp(
        Number(
          result.combinedValue
        ) ||
        0,
        0,
        100
      );


    const officialRating =
      clamp(
        Number(
          result.officialRating
        ) ||
        0,
        0,
        100
      );


    const remaining =
      clamp(
        Number.isFinite(
          Number(
            result.remainingEfficiency
          )
        )
          ? Number(
              result.remainingEfficiency
            )
          : (
              100 -
              combinedValue
            ),
        0,
        100
      );


    setText(
      els.graphCombinedValue,
      combinedValue +
      "%"
    );


    setText(
      els.graphWholePersonLabel,
      "100% Whole Person"
    );


    setText(
      els.graphRemaining,
      remaining +
      "% Remaining"
    );


    renderContributionTrack({
      ...result,

      combinedValue,

      remainingEfficiency:
        remaining
    });


    renderDisabilityRows(
      result
    );


    setText(
      els.buildCombinedFinal,
      combinedValue +
      "%"
    );


    setText(
      els.buildOfficialFinal,
      officialRating +
      "%"
    );
  }


  /* ============================================================
    18. COMPENSATION RENDERING
  ============================================================ */

  function renderCompensation(
    result,
    compensation
  ) {

    const monthly =
      compensation.ok
        ? compensation.monthlyVA
        : 0;


    // Project 12 months at the current estimate, using whole cents.
    const annual = Math.round(monthly * 100) * 12 / 100;

    setText(
      els.compensationAmount,
      money2(
        annual
      )
    );


    if (
      !els.compensationNote
    ) {

      return;
    }


    if (
      result.officialRating ===
      0
    ) {

      els.compensationNote.textContent =
        "Add a compensable disability rating to estimate monthly VA compensation.";

      return;
    }


    if (
      result.officialRating ===
        10 ||
      result.officialRating ===
        20
    ) {

      els.compensationNote.textContent =
        "At 10% and 20%, the standard VA compensation amount does not change based on dependent status.";

      return;
    }


    els.compensationNote.textContent =
      "Compensation is based on your estimated official VA rating and dependent profile. Dependent additions generally begin at a 30% VA disability rating.";
  }


  /* ============================================================
    19. ACCESSIBILITY ANNOUNCEMENT
  ============================================================ */

  let lastAnnouncement =
    "";


  function announce(
    result,
    compensation
  ) {

    if (
      !els.liveRegion
    ) {

      return;
    }


    const message =
      "Estimated VA rating " +
      result.officialRating +
      " percent. Combined value " +
      result.combinedValue +
      " percent. Estimated monthly compensation " +
      money2(
        compensation.monthlyVA ||
        0
      ) +
      ".";


    if (
      message ===
      lastAnnouncement
    ) {

      return;
    }


    lastAnnouncement =
      message;


    els.liveRegion.textContent =
      message;
  }


  /* ============================================================
    20. ASK AMY / PAGE EVENT + IFRAME BRIDGE

    PURPOSE
    -------------------------------------------------------------
    - Keep the existing same-window disability-updated event
    - Broadcast calculator state to the parent Webflow page
    - Answer Ask Amy state requests from the parent page

    MESSAGE CONTRACT
    -------------------------------------------------------------
    Calculator → Parent

    {
      type: "thewing:disability-updated",
      source: "thewing-disability-calculator",
      disability: <current calculator state>
    }

    Parent → Calculator

    {
      type: "thewing:disability-request-state",
      source: "ask-amy-disability"
    }

    CORE PRINCIPLE
    -------------------------------------------------------------
    TheWing calculates.
    Amy explains.
  ============================================================ */

  function cloneDisabilityState(
    state
  ) {

    if (
      !state ||
      typeof state !==
        "object"
    ) {

      return null;
    }


    try {

      return JSON.parse(
        JSON.stringify(
          state
        )
      );

    } catch (_) {

      return null;

    }
  }


  // Verified actual Webflow parent. www redirects here; Netlify is the
  // calculator host, not an observed parent. No suffix/wildcard matching.
  const APPROVED_PARENT_ORIGINS = new Set(["https://thewing.ai"]);
  let verifiedParentOrigin = null;

  function currentMessage(state) {
    return state ? {
      type: "thewing:disability-updated", source: "thewing-disability-calculator",
      status: "valid", disability: cloneDisabilityState(state)
    } : {
      // The deployed Amy bridge already clears its cached estimate on this type.
      type: "thewing:disability-cleared", source: "thewing-disability-calculator",
      status: currentInputStatus, disability: null
    };
  }

  function postDisabilityStateToParent(state) {
    if (!verifiedParentOrigin || window.parent === window) return;
    try { window.parent.postMessage(currentMessage(state), verifiedParentOrigin); }
    catch (_) { /* Calculator remains usable without an embedding page. */ }
  }

  function emitDisabilityEvent(state) {
    const message = currentMessage(state);
    try {
      window.dispatchEvent(new CustomEvent(message.type, {
        detail: state ? message.disability : {status: currentInputStatus, disability: null}
      }));
    } catch (_) { /* Calculator remains usable without same-page listeners. */ }
    postDisabilityStateToParent(state);
  }

  function respondToDisabilityStateRequest(event) {
    const message = event?.data;
    if (window.parent === window || event?.source !== window.parent || event.isTrusted !== true) return;
    if (!APPROVED_PARENT_ORIGINS.has(event.origin)) {
      verifiedParentOrigin = null;
      return;
    }
    if (!message || message.type !== "thewing:disability-request-state" || message.source !== "ask-amy-disability") return;
    // Browser-authenticated event.origin + exact parent WindowProxy is the
    // handshake. Referrers, message fields and URL parameters are never authority.
    verifiedParentOrigin = event.origin;
    postDisabilityStateToParent(currentState);
  }

  window.addEventListener(
    "message",
    respondToDisabilityStateRequest
  );


  /* ============================================================
    21. DYNAMIC DISABILITY INPUTS
  ============================================================ */

  function populateRatingOptions(
    select,
    selectedValue
  ) {

    VALID_RATINGS.forEach(
      rating => {

        const option =
          document.createElement(
            "option"
          );


        option.value =
          String(
            rating
          );


        option.textContent =
          rating +
          "%";


        if (
          rating ===
          selectedValue
        ) {

          option.selected =
            true;
        }


        select.appendChild(
          option
        );
      }
    );
  }


  function createDisabilityCard() {

    const card =
      document.createElement(
        "div"
      );


    card.className =
      "dc-rating-card";


    card.dataset.dynamicDisability =
      "true";


    const actions =
      document.createElement(
        "div"
      );


    actions.className =
      "dc-rating-card-actions";


    const remove =
      document.createElement(
        "button"
      );


    remove.type =
      "button";


    remove.className =
      "dc-remove-disability-button";


    remove.dataset.removeDisability =
      "true";


    remove.setAttribute(
      "aria-label",
      "Remove disability"
    );


    remove.textContent =
      "×";


    actions.appendChild(
      remove
    );


    const label =
      document.createElement(
        "label"
      );


    label.className =
      "dc-rating-label";


    const shell =
      document.createElement(
        "div"
      );


    shell.className =
      "dc-select-shell";


    const select =
      document.createElement(
        "select"
      );


    select.className =
      "dc-rating-select";


    select.name =
      "disability";


    select.dataset.disabilityRating =
      "";


    populateRatingOptions(
      select,
      0
    );


    const chevron =
      document.createElement(
        "span"
      );


    chevron.className =
      "dc-chevron";


    chevron.setAttribute(
      "aria-hidden",
      "true"
    );


    shell.append(
      select,
      chevron
    );


    card.append(
      actions,
      label,
      shell
    );


    return card;
  }


  function renumberDisabilityCards() {

    $$(
      ".dc-rating-card"
    ).forEach(
      (
        card,
        index
      ) => {

        const number =
          index +
          1;


        const label =
          card.querySelector(
            ".dc-rating-label"
          );


        const select =
          card.querySelector(
            "[data-disability-rating]"
          );


        if (
          !select
        ) {

          return;
        }


        const id =
          "dcDisability" +
          number;


        card.dataset.disabilityRow =
          String(
            number
          );


        select.id =
          id;


        select.name =
          "disability" +
          number;


        select.setAttribute(
          "aria-label",
          "Disability " +
          number +
          " rating"
        );


        if (
          label
        ) {

          label.htmlFor =
            id;


          label.textContent =
            "Disability " +
            number;
        }
      }
    );


    updateAddButtonState();
  }


  function updateAddButtonState() {

    if (
      !els.addDisabilityButton
    ) {

      return;
    }


    const atMaximum =
      getRatingSelects()
        .length >=
      MAX_DISABILITIES;


    els.addDisabilityButton.disabled =
      atMaximum;


    els.addDisabilityButton.setAttribute(
      "aria-label",
      atMaximum
        ? "Maximum number of disabilities reached"
        : "Add another disability"
    );
  }


  function addDisability() {

    if (
      !els.disabilityList ||
      !els.addDisabilityButton
    ) {

      return;
    }


    if (
      getRatingSelects()
        .length >=
      MAX_DISABILITIES
    ) {

      return;
    }


    const card =
      createDisabilityCard();


    els.disabilityList.insertBefore(
      card,
      els.addDisabilityButton
    );


    renumberDisabilityCards();


    const select =
      card.querySelector(
        "[data-disability-rating]"
      );


    if (
      select
    ) {

      select.focus();
    }


    run();
  }


  function removeDisability(
    button
  ) {

    const card =
      button.closest(
        ".dc-rating-card"
      );


    if (
      !card
    ) {

      return;
    }


    card.remove();


    renumberDisabilityCards();


    run();
  }


  /* ============================================================
    22. CALCULATOR STATE
  ============================================================ */

  let currentState =
    null;


  function buildState() {

    const ratings =
      readRatings();


    const result =
      calculateCombinedRating(
        ratings
      );


    const dependents =
      readDependents();


    const compensation =
      getVACompensation({

        rating:
          result.officialRating,

        spouse:
          dependents.spouse,

        dependentParents:
          dependents.dependentParents,

        childrenUnder18:
          dependents.childrenUnder18,

        childrenInSchoolOver18:
          dependents.childrenInSchoolOver18

      });


    return {

      runtimeVersion:
        DISABILITY_RUNTIME_VERSION,

      ruleVersion:
        COMBINED_RATING_RULE_VERSION,

      rateVersion:
        VA_RATE_VERSION,


      ratingsEntered:
        ratings.slice(),


      ratingsSorted:
        result.ratings.slice(),


      ratingEntries:
        result.ratingEntries.map(
          entry => ({
            ...entry
          })
        ),


      highestRating:
        result.highestRating,


      combinedValue:
        result.combinedValue,


      officialRating:
        result.officialRating,


      remainingEfficiency:
        result.remainingEfficiency,


      steps:
        result.steps.map(
          step => ({
            ...step
          })
        ),


      dependents:
        {
          ...dependents
        },


      compensation:
        {
          ...compensation
        }

    };
  }


  /* ============================================================
    23. MAIN RUN
  ============================================================ */

  let currentInputStatus = "empty";
  let currentInputError = null;
  const validationMessage = $("#dcInputError");
  const resultSections = $$(".dc-rating-build-section, .dc-compensation-section");

  function showInputStatus(status, error = null) {
    currentInputStatus = status;
    currentInputError = error?.message || null;
    ROOT.dataset.inputStatus = status;
    ROOT.dataset.inputValid = String(status === "valid");
    for (const element of $$('[aria-invalid="true"]')) {
      element.removeAttribute("aria-invalid");
      const descriptions = (element.getAttribute("aria-describedby") || "").split(/\s+/).filter(id => id && id !== "dcInputError");
      if (descriptions.length) element.setAttribute("aria-describedby", descriptions.join(" "));
      else element.removeAttribute("aria-describedby");
    }
    if (error?.element) {
      error.element.setAttribute("aria-invalid", "true");
      const ids = new Set((error.element.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean));
      ids.add("dcInputError");
      error.element.setAttribute("aria-describedby", [...ids].join(" "));
    }
    if (validationMessage) {
      validationMessage.textContent = currentInputError || "";
      validationMessage.hidden = status === "valid";
    }
    for (const section of resultSections) section.hidden = status !== "valid";
  }

  // Analytics uses only coarse counters; input values stay inside this app.
  const usage = window.TheWingCalculatorUsage?.create({
    id: "disability", root: ROOT,
    controls: "[data-disability-rating], #dcDependentProfile, #dcHasSpouse, #dcChildrenUnder18, #dcChildrenSchool, #dcDependentParents",
    buttons: "#dcAddDisabilityButton, [data-remove-disability]"
  });

  function run() {
    updateCustomDependentVisibility();
    let state;
    try { state = buildState(); }
    catch (error) {
      // Clear authority before notifying any listener; never send the last good estimate.
      currentState = null;
      showInputStatus(error.inputStatus || "invalid", error);
      ROOT.dataset.ready = "false";
      for (const key of ["combinedValue", "officialRating", "highestRating"]) delete ROOT.dataset[key];
      if (els.liveRegion) els.liveRegion.textContent = "Estimate unavailable. " + (currentInputError || "Correct the inputs.");
      emitDisabilityEvent(null);
      usage?.rendered(false);
      return null;
    }
    currentState = state;
    showInputStatus("valid");

    const result = {

      ratings:
        state.ratingsSorted,

      highestRating:
        state.highestRating,

      combinedValue:
        state.combinedValue,

      officialRating:
        state.officialRating,

      remainingEfficiency:
        state.remainingEfficiency,

      steps:
        state.steps

    };


    renderOverview(
      result,
      state.compensation
    );


    renderBuildGraph(
      result
    );


    renderCompensation(
      result,
      state.compensation
    );


    ROOT.dataset.combinedValue =
      String(
        state.combinedValue
      );


    ROOT.dataset.officialRating =
      String(
        state.officialRating
      );


    ROOT.dataset.highestRating =
      String(
        state.highestRating
      );


    ROOT.dataset.rateVersion =
      VA_RATE_VERSION;


    ROOT.dataset.ready =
      "true";


    announce(
      result,
      state.compensation
    );


    emitDisabilityEvent(
      state
    );


    usage?.rendered(true);
    return state;
  }


  /* ============================================================
    24. EVENT BINDING
  ============================================================ */

  if (
    els.disabilityList
  ) {

    els.disabilityList.addEventListener(
      "change",
      event => {

        if (
          event.target.matches(
            "[data-disability-rating]"
          )
        ) {

          run();
        }
      }
    );


    els.disabilityList.addEventListener(
      "click",
      event => {

        const removeButton =
          event.target.closest(
            "[data-remove-disability]"
          );


        if (
          removeButton
        ) {

          removeDisability(
            removeButton
          );
        }
      }
    );
  }


  if (
    els.addDisabilityButton
  ) {

    els.addDisabilityButton.addEventListener(
      "click",
      addDisability
    );
  }


  if (
    els.dependentProfile
  ) {

    els.dependentProfile.addEventListener(
      "change",
      () => {

        updateCustomDependentVisibility();

        run();
      }
    );
  }


  [
    els.hasSpouse,
    els.childrenUnder18,
    els.childrenSchool,
    els.dependentParents

  ].forEach(
    element => {

      if (
        !element
      ) {

        return;
      }


      element.addEventListener(
        "change",
        run
      );


      if (
        element.type ===
        "number"
      ) {

        element.addEventListener(
          "input",
          run
        );
      }
    }
  );


  /* ============================================================
    25. PUBLIC API
  ============================================================ */

  window.THEWING_DISABILITY =
    Object.freeze({

      version:
        DISABILITY_RUNTIME_VERSION,

      ruleVersion:
        COMBINED_RATING_RULE_VERSION,

      rateVersion:
        VA_RATE_VERSION,

      run,

      calculateCombinedRating,

      combineTwoRatings,

      roundFinalVARating,

      getVACompensation,

      readRatings,

      readDependents,


      getStatus() {
        return {status: currentInputStatus, error: currentInputError};
      },

      getState() {

        if (
          !currentState
        ) {

          return null;
        }


        return JSON.parse(
          JSON.stringify(
            currentState
          )
        );
      }

    });


  /* ============================================================
    26. INITIALIZE
  ============================================================ */

  function initialize() {

    renumberDisabilityCards();

    updateCustomDependentVisibility();

    updateAddButtonState();

    run();
  }


  initialize();

})();
