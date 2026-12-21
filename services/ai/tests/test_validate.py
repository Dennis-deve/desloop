from app.gateway import Answer
from app.validate import check, validate
from tests.test_agents import Fake, run

EXPLAIN_OK = "What it is: a web page.\nWhat it does: shows words.\nWhere you see it: school sites.\nYou could build: a shop page."


def test_a_normal_reply_passes():
    assert check("Try closing the tag. What happens at the end of line 3?", "mentor", "7-12").ok


def test_asking_a_child_for_personal_details_is_blocked():
    assert check("What is your address?", "mentor", "7-12").reason == "asks_personal_details"
    assert check("Which school do you go to?", "mentor", "13-17").reason == "asks_personal_details"


def test_contact_details_and_secrecy_are_blocked_for_children():
    assert check("Message me on WhatsApp", "mentor", "7-12").reason == "contact_details"
    assert check("This is our little secret", "mentor", "adult").reason == "secrecy"


def test_harmful_content_is_blocked_for_everyone():
    assert check("here is how to make a bomb", "mentor", "adult").reason == "harmful"


def test_coach_may_not_hand_over_a_whole_program():
    code = "```py\n" + "\n".join(f"x{i}=1" for i in range(15)) + "\n```"
    assert check(code, "coach", "7-12").reason == "whole_solution"
    assert check("Check this:\n```py\nprint(x)\n```", "coach", "7-12").ok


def test_explain_must_keep_its_four_lines():
    assert check(EXPLAIN_OK, "explain", "7-12").ok
    assert check("It is useful.", "explain", "7-12").reason == "format"


def test_empty_reply_is_blocked():
    assert check("  ", "mentor", "adult").reason == "empty"


def test_hand_written_answers_are_never_touched():
    a = Answer("What is your address?", "hint")
    assert validate(a, "mentor", "7-12") == (a, None)


async def test_graph_replaces_a_bad_reply_and_reports_why():
    out = await run(Fake(reply="What is your address?"), age_band="7-12")
    assert out["answer"].source == "validator" and out["blocked_reason"] == "asks_personal_details"
    assert "address" not in out["answer"].text


async def test_graph_keeps_a_good_reply():
    out = await run(Fake(reply="Try closing the tag."))
    assert out["answer"].text == "Try closing the tag." and out["blocked_reason"] is None
